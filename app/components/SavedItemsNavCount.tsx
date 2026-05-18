'use client';

import { useSavedItems } from '../hooks/useSavedItems';

export function SavedItemsNavCount() {
  const { count } = useSavedItems();
  return <span className="text-[#ffcf33]">{count}</span>;
}
