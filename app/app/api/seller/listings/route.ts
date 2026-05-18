import { NextResponse } from 'next/server';
import { createSellerListing } from '../../../../lib/icommerce-marketplace';
import { apiErrorResponse } from '../../../../lib/api-responses';
import { requireMarketplaceMutation } from '../../../../lib/marketplace-session';
import { optionalString, requiredPrice, requiredSku, requiredString } from '../../../../lib/marketplace-validation';

export async function POST(request: Request) {
  try {
    const session = requireMarketplaceMutation(request);
    const body = await request.json();
    const price = requiredPrice(body.price);

    const product = await createSellerListing({
      title: requiredString(body.title, 'title', 140),
      sku: requiredSku(body.sku),
      price,
      description: optionalString(body.description, 1200),
      sellerId: session.sellerId,
      sellerName: session.sellerName,
      sessionId: session.id,
    });

    return NextResponse.json({ product });
  } catch (error) {
    return apiErrorResponse(error, 'Failed to create listing');
  }
}
