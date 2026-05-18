import { NextResponse } from 'next/server';
import { checkoutCart, getCart } from '../../../lib/icommerce-marketplace';
import { apiErrorResponse, MarketplaceApiError } from '../../../lib/api-responses';
import { appendAuditEvent } from '../../../lib/marketplace-audit';
import { assertCartOwner, markCartCheckedOut, recordOrderOwnership } from '../../../lib/marketplace-ownership';
import { authorizePayment, capturePayment, voidPayment } from '../../../lib/marketplace-payments';
import { requireMarketplaceMutation } from '../../../lib/marketplace-session';
import {
  requiredEmail,
  requiredPostalCode,
  requiredStateCode,
  requiredString,
} from '../../../lib/marketplace-validation';

export async function POST(request: Request) {
  try {
    const session = requireMarketplaceMutation(request);
    const body = await request.json();
    const cartId = requiredString(body.cartId, 'cartId', 80);
    const email = requiredEmail(body.email);
    const fullName = requiredString(body.fullName, 'fullName', 120);
    const line1 = requiredString(body.line1, 'line1', 160);
    const city = requiredString(body.city, 'city', 80);
    const state = requiredStateCode(body.state);
    const postalCode = requiredPostalCode(body.postalCode);
    const country = body.country ? requiredString(body.country, 'country', 2).toUpperCase() : 'US';

    if (!/^[A-Z]{2}$/.test(country)) {
      throw new MarketplaceApiError('country must be an ISO 3166-1 alpha-2 code', 400);
    }

    await assertCartOwner(cartId, session.id);
    const cart = await getCart(cartId);
    if (!cart || cart.items.length === 0) {
      throw new MarketplaceApiError('Cart is empty', 400);
    }

    const paymentAuthorization = await authorizePayment({
      cartId,
      sessionId: session.id,
      email,
      amount: cart.grandTotal,
      currency: cart.currency,
    });

    try {
      const result = await checkoutCart({
        cartId,
        email,
        fullName,
        line1,
        city,
        state,
        postalCode,
        country,
      });
      const orderId = String(result.orderId || result.id || '');
      if (orderId) {
        await capturePayment(paymentAuthorization.id, orderId);
        await appendAuditEvent({
          eventType: 'payment.captured',
          actorType: 'system',
          actorId: 'simulated_usdc',
          entityType: 'payment',
          entityId: paymentAuthorization.id,
          message: `Captured ${cart.currency} ${cart.grandTotal.toFixed(2)} for order ${result.orderNumber || orderId}.`,
          metadata: {
            orderId,
            cartId,
            amount: cart.grandTotal,
            currency: cart.currency,
          },
        });
        await appendAuditEvent({
          eventType: 'order.payment_captured',
          actorType: 'system',
          actorId: 'simulated_usdc',
          entityType: 'order',
          entityId: orderId,
          message: `Payment authorization ${paymentAuthorization.id} was captured.`,
          metadata: {
            paymentAuthorizationId: paymentAuthorization.id,
            amount: cart.grandTotal,
            currency: cart.currency,
          },
        });
        await recordOrderOwnership({
          orderId,
          orderNumber: result.orderNumber,
          cartId,
          sessionId: session.id,
          email,
        });
        await appendAuditEvent({
          eventType: 'order.placed',
          actorType: 'buyer',
          actorId: session.id,
          entityType: 'order',
          entityId: orderId,
          message: `Order ${result.orderNumber || orderId} was placed through iCommerce checkout.`,
          metadata: {
            orderNumber: result.orderNumber || null,
            cartId,
            paymentAuthorizationId: paymentAuthorization.id,
            total: cart.grandTotal,
            currency: cart.currency,
          },
        });
        await markCartCheckedOut(cartId, session.id);
      }

      return NextResponse.json({
        ...result,
        paymentAuthorizationId: paymentAuthorization.id,
        paymentStatus: 'captured',
      });
    } catch (checkoutError) {
      await voidPayment(paymentAuthorization.id);
      throw checkoutError;
    }
  } catch (error) {
    return apiErrorResponse(error, 'Checkout failed');
  }
}
