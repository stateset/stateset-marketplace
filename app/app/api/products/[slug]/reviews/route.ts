import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { getMarketplaceProduct } from '../../../../../lib/icommerce-marketplace';
import { createProductReview, getProductReviews } from '../../../../../lib/marketplace-reviews';
import { apiErrorResponse } from '../../../../../lib/api-responses';
import { requireMarketplaceMutation } from '../../../../../lib/marketplace-session';
import { requiredRating, requiredString } from '../../../../../lib/marketplace-validation';

interface ReviewRouteContext {
  params: {
    slug: string;
  };
}

export async function GET(_request: Request, { params }: ReviewRouteContext) {
  const reviews = await getProductReviews(params.slug);
  return NextResponse.json({ reviews });
}

export async function POST(request: Request, { params }: ReviewRouteContext) {
  try {
    const session = requireMarketplaceMutation(request);
    const body = await request.json();
    const product = await getMarketplaceProduct(params.slug);
    if (!product) {
      return NextResponse.json({ error: 'Product was not found' }, { status: 404 });
    }

    const review = await createProductReview({
      productSlug: params.slug,
      productSku: product.sku,
      rating: requiredRating(body.rating),
      title: requiredString(body.title, 'title', 90),
      body: requiredString(body.body, 'body', 1200),
      authorName: requiredString(body.authorName, 'authorName', 60),
      customerSessionId: session.id,
    });

    revalidatePath(`/products/${params.slug}`);
    return NextResponse.json({ review });
  } catch (error) {
    return apiErrorResponse(error, 'Failed to create review');
  }
}
