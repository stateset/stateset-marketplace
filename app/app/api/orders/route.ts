import { NextResponse } from 'next/server';
import { getBuyerOperationsSummary, getMarketplaceOrdersForSession } from '../../../lib/icommerce-marketplace';
import { apiErrorResponse } from '../../../lib/api-responses';
import { requireMarketplaceSession } from '../../../lib/marketplace-session';

export async function GET() {
  try {
    const session = requireMarketplaceSession();
    const [orders, summary] = await Promise.all([
      getMarketplaceOrdersForSession(session.id),
      getBuyerOperationsSummary(session.id),
    ]);

    return NextResponse.json({ orders, summary });
  } catch (error) {
    return apiErrorResponse(error, 'Failed to read orders');
  }
}
