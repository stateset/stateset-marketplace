import { NextResponse } from 'next/server';
import {
  type SellerFulfillmentAction,
  updateSellerOrderFulfillment,
} from '../../../../../../lib/icommerce-marketplace';
import { apiErrorResponse, MarketplaceApiError } from '../../../../../../lib/api-responses';
import { appendAuditEvent } from '../../../../../../lib/marketplace-audit';
import { requireMarketplaceMutation } from '../../../../../../lib/marketplace-session';
import { optionalString, requiredString } from '../../../../../../lib/marketplace-validation';

interface FulfillmentRouteContext {
  params: {
    id: string;
  };
}

const actions: SellerFulfillmentAction[] = ['confirm', 'process', 'ship', 'deliver', 'cancel'];
const actionLabels: Record<SellerFulfillmentAction, string> = {
  confirm: 'confirmed',
  process: 'processing',
  ship: 'shipped',
  deliver: 'delivered',
  cancel: 'cancelled',
};

export async function POST(request: Request, { params }: FulfillmentRouteContext) {
  try {
    const session = requireMarketplaceMutation(request);
    const body = await request.json();
    const action = requiredString(body.action, 'action', 24) as SellerFulfillmentAction;
    if (!actions.includes(action)) {
      throw new MarketplaceApiError('action is not supported', 400);
    }

    const trackingNumber = optionalString(body.trackingNumber, 80);
    if (action === 'ship' && !trackingNumber) {
      throw new MarketplaceApiError('trackingNumber is required when shipping an order', 400);
    }

    const order = await updateSellerOrderFulfillment({
      sellerId: session.sellerId,
      orderId: params.id,
      action,
      trackingNumber,
    });

    await appendAuditEvent({
      eventType: action === 'ship' ? 'order.shipped' : `order.${action}`,
      actorType: 'seller',
      actorId: session.sellerId,
      entityType: 'order',
      entityId: order.id,
      message:
        action === 'ship'
          ? `Seller shipped ${order.orderNumber} with tracking ${trackingNumber}.`
          : `Seller marked ${order.orderNumber} as ${actionLabels[action]}.`,
      metadata: {
        orderNumber: order.orderNumber,
        trackingNumber: trackingNumber || null,
        sellerId: session.sellerId,
      },
    });

    return NextResponse.json({ order });
  } catch (error) {
    return apiErrorResponse(error, 'Failed to update fulfillment');
  }
}
