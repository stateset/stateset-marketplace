import Link from 'next/link';
import { getMarketplaceOrderForSession } from '../../../lib/icommerce-marketplace';
import { formatCurrency } from '../../../lib/marketplace-data';
import { getPaymentAuthorizationForOrder } from '../../../lib/marketplace-payments';
import { requireMarketplaceSession } from '../../../lib/marketplace-session';

interface ConfirmationPageProps {
  searchParams?: {
    orderId?: string;
  };
}

export default async function ConfirmationPage({ searchParams }: ConfirmationPageProps) {
  const session = requireMarketplaceSession();
  const order = searchParams?.orderId
    ? await getMarketplaceOrderForSession(searchParams.orderId, session.id)
    : null;
  const paymentAuthorization = order ? await getPaymentAuthorizationForOrder(order.id) : null;

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <div className="rounded-lg border border-[#d7dee8] bg-white p-8 shadow-sm">
        <div className="text-sm font-bold uppercase text-[#047857]">Order placed</div>
        <h1 className="mt-2 text-3xl font-black">Thanks. Your iCommerce order is confirmed.</h1>
        <p className="mt-3 text-[#526173]">
          The cart was completed through the StateSet embedded checkout API and converted into an order.
        </p>
        <dl className="mt-6 space-y-3 rounded bg-[#f3f6fa] p-4 text-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-[#526173]">Order number</dt>
            <dd className="font-mono font-bold">{order?.orderNumber || 'Pending'}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-[#526173]">Order ID</dt>
            <dd className="break-all font-mono font-bold">{order?.id || 'Pending'}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-[#526173]">Total charged</dt>
            <dd className="font-bold">{order ? formatCurrency(order.totalAmount, order.currency) : 'Pending'}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-[#526173]">Payment</dt>
            <dd className="font-mono font-bold capitalize">{paymentAuthorization?.status || 'Pending'}</dd>
          </div>
          {paymentAuthorization && (
            <div className="flex justify-between gap-4">
              <dt className="text-[#526173]">Authorization</dt>
              <dd className="break-all font-mono font-bold">{paymentAuthorization.id}</dd>
            </div>
          )}
        </dl>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/products" className="rounded-full bg-[#ffcf33] px-5 py-3 text-sm font-bold text-[#17202a] hover:bg-[#f6bd16]">
            Continue shopping
          </Link>
          <Link href="/orders" className="rounded-full border border-[#c8d2df] px-5 py-3 text-sm font-bold text-[#111827] hover:bg-[#f3f6fa]">
            View your orders
          </Link>
        </div>
      </div>
    </div>
  );
}
