import { NextResponse } from 'next/server';
import { adjustInventory } from '../../../../lib/icommerce-marketplace';
import { apiErrorResponse } from '../../../../lib/api-responses';
import { requireMarketplaceMutation } from '../../../../lib/marketplace-session';
import { requiredInteger, requiredSku, optionalString } from '../../../../lib/marketplace-validation';

export async function POST(request: Request) {
  try {
    const session = requireMarketplaceMutation(request);
    const body = await request.json();
    const quantity = requiredInteger(body.quantity, 'quantity', -10000, 10000);
    if (quantity === 0) {
      return NextResponse.json({ error: 'sku and non-zero quantity are required' }, { status: 400 });
    }

    const stock = await adjustInventory({
      sku: requiredSku(body.sku),
      quantity,
      reason: optionalString(body.reason, 160),
      sellerId: session.sellerId,
    });

    return NextResponse.json({ stock });
  } catch (error) {
    return apiErrorResponse(error, 'Failed to adjust inventory');
  }
}
