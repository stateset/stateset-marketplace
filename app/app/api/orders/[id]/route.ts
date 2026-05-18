import { NextResponse } from 'next/server';
import { getMarketplaceOrderForSession, getMarketplaceReturnsForSession } from '../../../../lib/icommerce-marketplace';
import { apiErrorResponse } from '../../../../lib/api-responses';
import { getAuditEvents } from '../../../../lib/marketplace-audit';
import { getPaymentAuthorizationForOrder } from '../../../../lib/marketplace-payments';
import { requireMarketplaceSession } from '../../../../lib/marketplace-session';

interface OrderRouteContext {
  params: {
    id: string;
  };
}

export async function GET(_request: Request, { params }: OrderRouteContext) {
  try {
    const session = requireMarketplaceSession();
    const [order, returns] = await Promise.all([
      getMarketplaceOrderForSession(params.id, session.id),
      getMarketplaceReturnsForSession(session.id),
    ]);

    if (!order) {
      return NextResponse.json({ error: 'Order was not found for this session' }, { status: 404 });
    }

    const [paymentAuthorization, auditEvents] = await Promise.all([
      getPaymentAuthorizationForOrder(order.id),
      getAuditEvents({ entityType: 'order', entityId: order.id, limit: 20 }),
    ]);

    return NextResponse.json({
      order,
      returns: returns.filter((entry) => entry.orderId === order.id),
      paymentAuthorization,
      auditEvents,
    });
  } catch (error) {
    return apiErrorResponse(error, 'Failed to read order');
  }
}
