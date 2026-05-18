import { mkdirSync } from 'fs';
import { readFile, rename, writeFile } from 'fs/promises';
import path from 'path';
import { getMarketplaceOrdersForSession } from './icommerce-marketplace';

export interface ProductReview {
  id: string;
  productSlug: string;
  productSku: string;
  rating: number;
  title: string;
  body: string;
  authorName: string;
  customerSessionId?: string;
  verifiedPurchase: boolean;
  helpfulCount: number;
  createdAt: string;
}

export interface ReviewSummary {
  rating: number;
  count: number;
  distribution: Record<1 | 2 | 3 | 4 | 5, number>;
}

export interface CreateReviewInput {
  productSlug: string;
  productSku: string;
  rating: number;
  title: string;
  body: string;
  authorName: string;
  customerSessionId: string;
}

const REVIEW_STORE_PATH = path.join(process.cwd(), 'data', 'product-reviews.json');
let reviewQueue: Promise<unknown> = Promise.resolve();

function withReviewLock<T>(operation: () => Promise<T>): Promise<T> {
  const next = reviewQueue.then(operation, operation);
  reviewQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

async function readReviews(): Promise<ProductReview[]> {
  try {
    const raw = await readFile(REVIEW_STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as ProductReview[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeReviews(reviews: ProductReview[]): Promise<void> {
  mkdirSync(path.dirname(REVIEW_STORE_PATH), { recursive: true });
  const tempPath = `${REVIEW_STORE_PATH}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tempPath, `${JSON.stringify(reviews, null, 2)}\n`);
  await rename(tempPath, REVIEW_STORE_PATH);
}

function clampRating(value: number): 1 | 2 | 3 | 4 | 5 {
  return Math.min(5, Math.max(1, Math.round(value))) as 1 | 2 | 3 | 4 | 5;
}

function cleanText(value: string, fallback: string, maxLength: number): string {
  const cleaned = value.trim().replace(/\s+/g, ' ');
  return (cleaned || fallback).slice(0, maxLength);
}

async function hasPurchasedSku(sessionId: string, sku: string): Promise<boolean> {
  const orders = await getMarketplaceOrdersForSession(sessionId);
  return orders.some((order) => order.items.some((item) => item.sku === sku));
}

export async function getProductReviews(productSlug: string): Promise<ProductReview[]> {
  const reviews = await readReviews();
  return reviews
    .filter((review) => review.productSlug === productSlug)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export async function getReviewSummary(
  productSlug: string,
  fallbackRating: number,
  fallbackCount: number,
): Promise<ReviewSummary> {
  const reviews = await getProductReviews(productSlug);
  const distribution: Record<1 | 2 | 3 | 4 | 5, number> = {
    1: 0,
    2: 0,
    3: 0,
    4: 0,
    5: 0,
  };

  if (reviews.length === 0) {
    const fallbackBucket = clampRating(fallbackRating);
    distribution[fallbackBucket] = fallbackCount;
    return {
      rating: fallbackRating,
      count: fallbackCount,
      distribution,
    };
  }

  let total = 0;
  for (const review of reviews) {
    const bucket = clampRating(review.rating);
    distribution[bucket] += 1;
    total += bucket;
  }

  return {
    rating: Number((total / reviews.length).toFixed(1)),
    count: reviews.length,
    distribution,
  };
}

export async function createProductReview(input: CreateReviewInput): Promise<ProductReview> {
  return withReviewLock(async () => {
    const reviews = await readReviews();
    const rating = clampRating(input.rating);
    const verifiedPurchase = await hasPurchasedSku(input.customerSessionId, input.productSku);
    const review: ProductReview = {
      id: `rev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
      productSlug: input.productSlug,
      productSku: input.productSku,
      rating,
      title: cleanText(input.title, `${rating}-star review`, 90),
      body: cleanText(input.body, 'No review body provided.', 1200),
      authorName: cleanText(input.authorName, 'Marketplace buyer', 60),
      customerSessionId: input.customerSessionId,
      verifiedPurchase,
      helpfulCount: 0,
      createdAt: new Date().toISOString(),
    };

    await writeReviews([review, ...reviews]);
    return review;
  });
}
