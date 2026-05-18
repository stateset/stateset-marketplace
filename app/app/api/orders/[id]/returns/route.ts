import { NextResponse } from 'next/server';
import { createReturnRequest, getMarketplaceOrderForSession } from '../../../../../lib/icommerce-marketplace';
import { apiErrorResponse, MarketplaceApiError } from '../../../../../lib/api-responses';
import { requireMarketplaceMutation } from '../../../../../lib/marketplace-session';
import { optionalString, requiredInteger, requiredString } from '../../../../../lib/marketplace-validation';

interface ReturnRouteContext {
  params: {
    id: string;
  };
}

export async function POST(request: Request, { params }: ReturnRouteContext) {
  try {
    const session = requireMarketplaceMutation(request);
    const body = await request.json();
    const orderItemId = requiredString(body.orderItemId, 'orderItemId', 80);
    const reason = requiredString(body.reason, 'reason', 80);

    const order = await getMarketplaceOrderForSession(params.id, session.id);
    if (!order) {
      return NextResponse.json({ error: 'Order was not found for this session' }, { status: 404 });
    }

    const item = order.items.find((entry) => entry.id === orderItemId);
    if (!item) {
      return NextResponse.json({ error: 'Order item was not found for this order' }, { status: 400 });
    }

    const quantity = Math.min(requiredInteger(body.quantity || 1, 'quantity', 1, item.quantity), item.quantity);
    if (!['wrong_item', 'defective', 'not_as_described', 'changed_mind', 'other'].includes(reason)) {
      throw new MarketplaceApiError('reason is not supported', 400);
    }

    const returnRequest = await createReturnRequest({
      orderId: order.id,
      orderItemId: item.id,
      quantity,
      reason,
      reasonDetails: optionalString(body.reasonDetails, 600),
    });

    return NextResponse.json({ return: returnRequest });
  } catch (error) {
    return apiErrorResponse(error, 'Failed to create return request');
  }
}
