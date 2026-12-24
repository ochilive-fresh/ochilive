import { useEffect, useRef } from 'react';
import { ADSENSE_CLIENT, adsenseSlot } from '../config/adsense';

// Never request ads while the terms gate or winner popup overlays the app.
const isUiBlocked = () =>
  document.body.dataset.termsBlocked === '1' || document.body.dataset.winnerPopup === '1';

export default function NetworkAdSlot({ placement = 'feed', className = '' }) {
  const slot = adsenseSlot(placement);
  const insRef = useRef(null);
  const pushedRef = useRef(false);

  useEffect(() => {
    if (!ADSENSE_CLIENT || !slot || pushedRef.current) return undefined;
    const element = insRef.current;
    if (!element || typeof IntersectionObserver === 'undefined') return undefined;

    let visible = false;
    let retryTimer = null;

    const tryPush = () => {
      if (pushedRef.current || !visible || isUiBlocked()) return;
      pushedRef.current = true;
      try {
        (window.adsbygoogle = window.adsbygoogle || []).push({});
      } catch {
        // AdSense script may not be loaded yet; the array queue handles it.
      }
    };

    // If a blocking overlay is up, keep checking briefly until it clears.
    const armRetry = () => {
      if (retryTimer || pushedRef.current) return;
      let attempts = 0;
      retryTimer = setInterval(() => {
        attempts += 1;
        tryPush();
        if (pushedRef.current || attempts >= 30) clearInterval(retryTimer);
      }, 2000);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.5) {
            visible = true;
            tryPush();
            if (!pushedRef.current) armRetry();
          }
        });
      },
      { threshold: [0, 0.5] }
    );
    observer.observe(element);

    return () => {
      observer.disconnect();
      if (retryTimer) clearInterval(retryTimer);
    };
  }, [slot]);

  if (!ADSENSE_CLIENT || !slot) return null;

  return (
    <div className={`relative ${className}`}>
      <span className="absolute left-3 top-3 z-20 rounded-full border border-white/10 bg-black/55 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.14em] text-white backdrop-blur-md">
        Ad
      </span>
      <ins
        ref={insRef}
        className="adsbygoogle"
        style={{ display: 'block' }}
        data-ad-client={ADSENSE_CLIENT}
        data-ad-slot={slot}
        data-ad-format="auto"
        data-full-width-responsive="true"
      />
    </div>
  );
}
