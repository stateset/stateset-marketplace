'use client';

import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import { marketplaceJsonHeaders } from '../lib/client-security';

interface ProductReviewFormProps {
  productSlug: string;
}

export function ProductReviewForm({ productSlug }: ProductReviewFormProps) {
  const router = useRouter();
  const [status, setStatus] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function submitReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setIsSubmitting(true);
    setStatus(null);

    try {
      const response = await fetch(`/api/products/${productSlug}/reviews`, {
        method: 'POST',
        headers: marketplaceJsonHeaders(),
        body: JSON.stringify({
          rating: Number(formData.get('rating')),
          title: formData.get('title'),
          body: formData.get('body'),
          authorName: formData.get('authorName'),
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Failed to submit review');
      }

      setStatus(data.review.verifiedPurchase ? 'Review submitted. A matching order was found.' : 'Review submitted.');
      event.currentTarget.reset();
      router.refresh();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Failed to submit review');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form onSubmit={submitReview} className="rounded-lg border border-[#d7dee8] bg-white p-5 shadow-sm">
      <h3 className="text-lg font-black">Write a customer review</h3>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <label className="block">
          <span className="text-sm font-bold">Your name</span>
          <input name="authorName" required className="mt-1 w-full rounded border border-[#c8d2df] px-3 py-2 outline-none focus:border-[#0f766e]" />
        </label>
        <label className="block">
          <span className="text-sm font-bold">Rating</span>
          <select name="rating" required defaultValue="5" className="mt-1 w-full rounded border border-[#c8d2df] px-3 py-2 outline-none focus:border-[#0f766e]">
            <option value="5">5 stars</option>
            <option value="4">4 stars</option>
            <option value="3">3 stars</option>
            <option value="2">2 stars</option>
            <option value="1">1 star</option>
          </select>
        </label>
        <label className="block md:col-span-2">
          <span className="text-sm font-bold">Headline</span>
          <input name="title" required className="mt-1 w-full rounded border border-[#c8d2df] px-3 py-2 outline-none focus:border-[#0f766e]" />
        </label>
        <label className="block md:col-span-2">
          <span className="text-sm font-bold">Review</span>
          <textarea name="body" required rows={4} className="mt-1 w-full rounded border border-[#c8d2df] px-3 py-2 outline-none focus:border-[#0f766e]" />
        </label>
      </div>
      {status && <div className="mt-4 rounded bg-[#f3f6fa] p-3 text-sm text-[#243142]">{status}</div>}
      <button
        type="submit"
        disabled={isSubmitting}
        className="mt-5 rounded-full bg-[#ffcf33] px-5 py-3 text-sm font-bold text-[#17202a] hover:bg-[#f6bd16] disabled:cursor-wait disabled:opacity-70"
      >
        {isSubmitting ? 'Submitting...' : 'Submit review'}
      </button>
    </form>
  );
}
