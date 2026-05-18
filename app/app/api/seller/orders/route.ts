import { NextResponse } from 'next/server';
import { getSellerOperationsSummary } from '../../../../lib/icommerce-marketplace';
import { apiErrorResponse } from '../../../../lib/api-responses';
import { requireMarketplaceSession } from '../../../../lib/marketplace-session';

export async function GET() {
  try {
    const session = requireMarketplaceSession();
    const summary = await getSellerOperationsSummary(session.sellerId);
    return NextResponse.json({ orders: summary.orders, summary });
  } catch (error) {
    return apiErrorResponse(error, 'Failed to read seller orders');
  }
}
