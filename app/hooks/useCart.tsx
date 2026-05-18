'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { marketplaceJsonHeaders } from '../lib/client-security';

interface CartItem {
  id: string;
  productId?: string;
  sku: string;
  name: string;
  imageUrl?: string;
  quantity: number;
  unitPrice: number;
  total: number;
}

interface Cart {
  id: string;
  cartNumber?: string;
  status: string;
  currency: string;
  subtotal: number;
  taxAmount: number;
  shippingAmount: number;
  discountAmount: number;
  grandTotal: number;
  itemCount: number;
  items: CartItem[];
}

interface CartContextValue {
  cart: Cart | null;
  isLoading: boolean;
  itemCount: number;
  loadCart: (cartId?: string) => Promise<Cart | null>;
  addItem: (item: {
    productId?: string;
    sku: string;
    name?: string;
    imageUrl?: string;
    unitPrice?: number;
    quantity?: number;
  }, options?: { mode?: 'standard' | 'buy_now'; replace?: boolean }) => Promise<Cart>;
  updateQuantity: (itemId: string, quantity: number) => Promise<void>;
  removeItem: (itemId: string) => Promise<void>;
  clearCart: () => void;
}

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [cart, setCart] = useState<Cart | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const loadCart = useCallback(async (cartId?: string) => {
    setIsLoading(true);
    try {
      const url = cartId ? `/api/cart?cartId=${encodeURIComponent(cartId)}` : '/api/cart';
      const response = await fetch(url);
      const data = response.ok ? await response.json() : null;
      setCart(data?.cart || null);
      return data?.cart || null;
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCart();
  }, [loadCart]);

  const persistCart = useCallback((nextCart: Cart) => {
    setCart(nextCart);
  }, []);

  const addItem = useCallback(
    async (item: {
      productId?: string;
      sku: string;
      name?: string;
      imageUrl?: string;
      unitPrice?: number;
      quantity?: number;
    }, options?: { mode?: 'standard' | 'buy_now'; replace?: boolean }) => {
      setIsLoading(true);
      try {
        const response = await fetch('/api/cart', {
          method: 'POST',
          headers: marketplaceJsonHeaders(),
          body: JSON.stringify({
            productId: item.productId,
            sku: item.sku,
            quantity: item.quantity,
            mode: options?.mode,
            replace: options?.replace,
          }),
        });
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.error || 'Failed to add item');
        }
        persistCart(data.cart);
        return data.cart as Cart;
      } finally {
        setIsLoading(false);
      }
    },
    [persistCart],
  );

  const updateQuantity = useCallback(
    async (itemId: string, quantity: number) => {
      if (!cart) {
        return;
      }

      setIsLoading(true);
      try {
        const response = await fetch('/api/cart', {
          method: 'PATCH',
          headers: marketplaceJsonHeaders(),
          body: JSON.stringify({ cartId: cart.id, itemId, quantity }),
        });
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.error || 'Failed to update cart');
        }
        persistCart(data.cart);
      } finally {
        setIsLoading(false);
      }
    },
    [cart, persistCart],
  );

  const removeItem = useCallback(
    async (itemId: string) => {
      if (!cart) {
        return;
      }

      setIsLoading(true);
      try {
        const response = await fetch('/api/cart', {
          method: 'DELETE',
          headers: marketplaceJsonHeaders(),
          body: JSON.stringify({ cartId: cart.id, itemId }),
        });
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.error || 'Failed to remove item');
        }
        persistCart(data.cart);
      } finally {
        setIsLoading(false);
      }
    },
    [cart, persistCart],
  );

  const clearCart = useCallback(() => {
    if (cart?.id) {
      fetch('/api/cart', {
        method: 'DELETE',
        headers: marketplaceJsonHeaders(),
        body: JSON.stringify({ cartId: cart.id }),
      }).catch(() => undefined);
    }
    setCart(null);
  }, [cart?.id]);

  const value = useMemo(
    () => ({
      cart,
      isLoading,
      itemCount: cart?.itemCount || 0,
      loadCart,
      addItem,
      updateQuantity,
      removeItem,
      clearCart,
    }),
    [addItem, cart, clearCart, isLoading, loadCart, removeItem, updateQuantity],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error('useCart must be used inside CartProvider');
  }
  return context;
}
