import { useEffect, useState } from "react";

type Offer = { tabId: string; before: string; after?: string };

/**
 * Whether the current message may offer Undo. Undo takes back the latest change, so the offer
 * lasts only while the change it was made for is still the latest one in the tab it was made in.
 */
export function useUndoOffer(activeTabId: string, source: string) {
  const [offer, setOffer] = useState<Offer | null>(null);

  useEffect(() => {
    setOffer((current) => (current ? followOffer(current, activeTabId, source) : null));
  }, [activeTabId, source]);

  return {
    undoAvailable: offer !== null,
    /** Call right after the change, while `source` still holds the text from before it. */
    offerUndo: () => setOffer({ tabId: activeTabId, before: source }),
    clearUndo: () => setOffer(null),
  };
}

export function followOffer(offer: Offer, activeTabId: string, source: string): Offer | null {
  if (activeTabId !== offer.tabId) return null;
  if (offer.after === undefined) return source === offer.before ? offer : { ...offer, after: source };
  return source === offer.after ? offer : null;
}
