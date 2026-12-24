// Google AdSense network fallback configuration. Everything stays off until
// VITE_ADSENSE_CLIENT and the per-placement slot IDs are set.
const CLIENT = import.meta.env.VITE_ADSENSE_CLIENT;
const SLOTS = {
  feed: import.meta.env.VITE_ADSENSE_SLOT_FEED,
  room: import.meta.env.VITE_ADSENSE_SLOT_ROOM,
  story: import.meta.env.VITE_ADSENSE_SLOT_STORY,
};

export const ADSENSE_CLIENT = CLIENT;
export const adsenseSlot = (placement) => SLOTS[placement] || '';
export const isNetworkAdEnabled = (placement) => Boolean(CLIENT && SLOTS[placement]);
