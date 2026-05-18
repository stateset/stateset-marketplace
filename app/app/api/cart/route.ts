import { NextResponse } from 'next/server';
import { addCartItem, getCart, removeCartItem, updateCartItem } from '../../../lib/icommerce-marketplace';
import { apiErrorResponse } from '../../../lib/api-responses';
import { abandonCart, assertCartOwner, claimCart, getActiveCartId, type CartMode } from '../../../lib/marketplace-ownership';
import { requireMarketplaceMutation, requireMarketplaceSession } from '../../../lib/marketplace-session';
import { requiredInteger, requiredSku } from '../../../lib/marketplace-validation';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const session = requireMarketplaceSession();
    const cartId = searchParams.get('cartId') || (await getActiveCartId(session.id));
    if (!cartId) {
      return NextResponse.json({ cart: null });
    }
    await assertCartOwner(cartId, session.id);
    const cart = await getCart(cartId);
    return NextResponse.json({ cart });
  } catch (error) {
    return apiErrorResponse(error, 'Failed to read cart');
  }
}

export async function POST(request: Request) {
  try {
    const session = requireMarketplaceMutation(request);
    const body = await request.json();
    const mode: CartMode = body.mode === 'buy_now' ? 'buy_now' : 'standard';
    const activeCartId = body.replace ? null : await getActiveCartId(session.id, mode);
    const cart = await addCartItem({
      cartId: activeCartId,
      productId: typeof body.productId === 'string' ? body.productId : undefined,
      sku: body.sku ? requiredSku(body.sku) : undefined,
      quantity: requiredInteger(body.quantity || 1, 'quantity', 1, 99),
    });
    await claimCart({ cartId: cart.id, sessionId: session.id, mode });
    return NextResponse.json({ cart });
  } catch (error) {
    return apiErrorResponse(error, 'Failed to add cart item');
  }
}

export async function PATCH(request: Request) {
  try {
    const session = requireMarketplaceMutation(request);
    const body = await request.json();
    const cartId = body.cartId || (await getActiveCartId(session.id));
    if (!cartId) {
      return NextResponse.json({ error: 'No active cart found' }, { status: 404 });
    }
    await assertCartOwner(cartId, session.id);
    const cart = await updateCartItem(cartId, body.itemId, requiredInteger(body.quantity, 'quantity', 0, 99));
    return NextResponse.json({ cart });
  } catch (error) {
    return apiErrorResponse(error, 'Failed to update cart item');
  }
}

export async function DELETE(request: Request) {
  try {
    const session = requireMarketplaceMutation(request);
    const body = await request.json();
    const cartId = body.cartId || (await getActiveCartId(session.id));
    if (!cartId) {
      return NextResponse.json({ cart: null });
    }
    await assertCartOwner(cartId, session.id);
    if (!body.itemId) {
      await abandonCart(cartId, session.id);
      return NextResponse.json({ cart: null });
    }
    const cart = await removeCartItem(cartId, body.itemId);
    return NextResponse.json({ cart });
  } catch (error) {
    return apiErrorResponse(error, 'Failed to remove cart item');
  }
}
