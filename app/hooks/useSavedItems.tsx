'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

export interface SavedMarketplaceItem {
  id: string;
  slug: string;
  sku: string;
  title: string;
  price: number;
  imageUrl: string;
  imageAlt: string;
  seller: string;
  savedAt: string;
}

const SAVED_ITEMS_KEY = 'stateset_marketplace_saved_items';

function readSavedItems(): SavedMarketplaceItem[] {
  try {
    const raw = window.localStorage.getItem(SAVED_ITEMS_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw) as SavedMarketplaceItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeSavedItems(items: SavedMarketplaceItem[]) {
  window.localStorage.setItem(SAVED_ITEMS_KEY, JSON.stringify(items));
  window.dispatchEvent(new CustomEvent('stateset:saved-items-changed'));
}

export function useSavedItems() {
  const [items, setItems] = useState<SavedMarketplaceItem[]>([]);

  useEffect(() => {
    setItems(readSavedItems());

    function refresh() {
      setItems(readSavedItems());
    }

    window.addEventListener('storage', refresh);
    window.addEventListener('stateset:saved-items-changed', refresh);
    return () => {
      window.removeEventListener('storage', refresh);
      window.removeEventListener('stateset:saved-items-changed', refresh);
    };
  }, []);

  const saveItem = useCallback((item: Omit<SavedMarketplaceItem, 'savedAt'>) => {
    const current = readSavedItems();
    const next = [
      { ...item, savedAt: new Date().toISOString() },
      ...current.filter((existing) => existing.sku !== item.sku),
    ];
    writeSavedItems(next.slice(0, 100));
    setItems(next.slice(0, 100));
  }, []);

  const removeItem = useCallback((sku: string) => {
    const next = readSavedItems().filter((item) => item.sku !== sku);
    writeSavedItems(next);
    setItems(next);
  }, []);

  const isSaved = useCallback(
    (sku: string) => items.some((item) => item.sku === sku),
    [items],
  );

  return useMemo(
    () => ({
      items,
      count: items.length,
      saveItem,
      removeItem,
      isSaved,
    }),
    [isSaved, items, removeItem, saveItem],
  );
}
