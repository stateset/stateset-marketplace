'use client';

import { useSavedItems, type SavedMarketplaceItem } from '../hooks/useSavedItems';

type SaveForLaterButtonProps = Omit<SavedMarketplaceItem, 'savedAt'> & {
  compact?: boolean;
};

export function SaveForLaterButton({ compact = false, ...item }: SaveForLaterButtonProps) {
  const { isSaved, saveItem, removeItem } = useSavedItems();
  const saved = isSaved(item.sku);

  function toggleSaved() {
    if (saved) {
      removeItem(item.sku);
    } else {
      saveItem(item);
    }
  }

  return (
    <button
      type="button"
      onClick={toggleSaved}
      className={`rounded-full border border-[#c8d2df] bg-white font-bold text-[#17202a] transition hover:bg-[#f3f6fa] ${
        compact ? 'px-3 py-1.5 text-xs' : 'w-full px-5 py-3 text-sm'
      }`}
    >
      {saved ? 'Saved' : 'Save for Later'}
    </button>
  );
}
