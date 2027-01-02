import { useEffect, useRef, useState } from 'react';
import { adsterraUnit, isAdsterraEnabled } from '../config/adsterra';

// Never inject while the terms gate or winner popup overlays the app.
const isUiBlocked = () =>
  document.body.dataset.termsBlocked === '1' || document.body.dataset.winnerPopup === '1';

// Renders an Adsterra unit inside a sandboxed iframe. allow-same-origin is
// deliberately omitted: the ad document gets an opaque origin, so the
// third-party script cannot reach the app's DOM, storage or auth token.
// allow-popups(+escape) lets ad creatives open their landing pages on tap.
const IFRAME_SANDBOX = 'allow-scripts allow-popups allow-popups-to-escape-sandbox';

export default function AdsterraSlot({ placement = 'feed', className = '' }) {
  const unit = adsterraUnit(placement);
  const wrapRef = useRef(null);
  const [srcdoc, setSrcdoc] = useState('');

  useEffect(() => {
    if (!unit || !isAdsterraEnabled(placement)) return undefined;
    const element = wrapRef.current;
    if (!element || typeof IntersectionObserver === 'undefined') return undefined;

    let loaded = false;
    let retryTimer = null;

    const inject = () => {
      if (loaded || isUiBlocked()) return false;
      loaded = true;
      setSrcdoc(unit.srcdoc);
      return true;
    };

    const armRetry = () => {
      if (retryTimer || loaded) return;
      let attempts = 0;
      retryTimer = setInterval(() => {
        attempts += 1;
        inject();
        if (loaded || attempts >= 30) clearInterval(retryTimer);
      }, 2000);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.4) {
            observer.disconnect();
            if (!inject()) armRetry();
          }
        });
      },
      { rootMargin: '300px', threshold: [0, 0.4] },
    );
    observer.observe(element);

    return () => {
      observer.disconnect();
      if (retryTimer) clearInterval(retryTimer);
    };
  }, [placement, unit]);

  if (!unit || !isAdsterraEnabled(placement)) return null;

  const inner = unit.kind === 'fixed' ? (
    <iframe
      sandbox={IFRAME_SANDBOX}
      srcDoc={srcdoc}
      title="Advertisement"
      className="block border-0"
      style={{ width: unit.width, height: unit.height }}
    />
  ) : (
    <iframe
      sandbox={IFRAME_SANDBOX}
      srcDoc={srcdoc}
      title="Advertisement"
      className="block h-full w-full border-0"
    />
  );

  return (
    <div ref={wrapRef} className={`relative ${className}`}>
      <span className="absolute left-3 top-3 z-20 rounded-full border border-white/10 bg-black/55 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.14em] text-white backdrop-blur-md">
        Ad
      </span>
      <div className={unit.kind === 'fixed' ? 'flex h-full w-full items-center justify-center' : 'h-full w-full'}>
        {srcdoc ? inner : <div className="h-full w-full" aria-hidden="true" />}
      </div>
    </div>
  );
}
