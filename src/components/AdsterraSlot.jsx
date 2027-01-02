import { useEffect, useRef, useState } from 'react';
import { adsterraUnit, isAdsterraEnabled } from '../config/adsterra';

// Never inject while the terms gate or winner popup overlays the app.
const isUiBlocked = () =>
  document.body.dataset.termsBlocked === '1' || document.body.dataset.winnerPopup === '1';

// Renders an Adsterra unit inside a sandboxed iframe. allow-same-origin is
// deliberately omitted: the ad document gets an opaque origin, so the
// third-party script cannot reach the app's DOM, storage or auth token.
// allow-popups(+escape) lets ad creatives open their landing pages on tap.
// postMessage still works, so the srcdoc reports whether it filled.
const IFRAME_SANDBOX = 'allow-scripts allow-popups allow-popups-to-escape-sandbox';

// The srcdoc reports ~3s after load; this failsafe collapses the slot if no
// report ever arrives (e.g. the probe script could not run).
const FILL_FAILSAFE_MS = 9000;

// Fixed-height media area for the fill (native) unit: the card width is
// used, height is capped so tall creatives are clipped instead of pushing
// the layout around. Mirrors a typical native banner aspect.
const FILL_FRAME_CLASS = 'h-[280px] w-full sm:h-[320px]';

export default function AdsterraSlot({ placement = 'feed', className = '', onEmpty }) {
  const unit = adsterraUnit(placement);
  const wrapRef = useRef(null);
  const iframeRef = useRef(null);
  const [srcdoc, setSrcdoc] = useState('');
  const [failed, setFailed] = useState(false);
  const reportedRef = useRef(false);
  const failsafeRef = useRef(null);
  const onEmptyRef = useRef(onEmpty);
  onEmptyRef.current = onEmpty;

  const collapse = () => {
    setFailed(true);
    onEmptyRef.current?.();
  };

  // The sandboxed document posts {__ochiAdsterra:true, filled} ~3s after
  // load. filled=false means no-fill: collapse instead of a blank box.
  useEffect(() => {
    const onMessage = (event) => {
      const data = event.data;
      if (!data || data.__ochiAdsterra !== true) return;
      if (event.source !== iframeRef.current?.contentWindow) return;
      reportedRef.current = true;
      if (data.filled === false) collapse();
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
      failsafeRef.current = window.setTimeout(() => {
        if (!reportedRef.current) collapse();
      }, FILL_FAILSAFE_MS);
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
      if (failsafeRef.current) window.clearTimeout(failsafeRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placement, unit]);

  useEffect(() => () => {
    if (failsafeRef.current) window.clearTimeout(failsafeRef.current);
  }, []);

  if (!unit || !isAdsterraEnabled(placement) || failed) return null;

  const frame = unit.kind === 'fixed' ? (
    <iframe
      ref={iframeRef}
      sandbox={IFRAME_SANDBOX}
      srcDoc={srcdoc}
      title="Advertisement"
      className="block shrink-0 border-0"
      style={{ width: unit.width, height: unit.height }}
    />
  ) : (
    <iframe
      ref={iframeRef}
      sandbox={IFRAME_SANDBOX}
      srcDoc={srcdoc}
      title="Advertisement"
      className={`block border-0 ${FILL_FRAME_CLASS}`}
    />
  );

  // Placeholder reserves the exact frame box so the card never jumps when
  // the ad document loads.
  const placeholder = unit.kind === 'fixed'
    ? <div aria-hidden="true" style={{ width: unit.width, height: unit.height }} />
    : <div aria-hidden="true" className={FILL_FRAME_CLASS} />;

  return (
    <div
      ref={wrapRef}
      data-adsterra-card
      className={`relative flex flex-col overflow-hidden rounded-[var(--ochi-radius-card)] border border-[var(--ochi-line)] bg-[var(--ochi-surface)] ${className}`}
    >
      <div className="px-3 pb-1 pt-3">
        <span className="inline-flex items-center rounded-full border border-white/10 bg-black/55 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.14em] text-white">
          AD
        </span>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center p-3 pt-0">
        {srcdoc ? frame : placeholder}
      </div>
    </div>
  );
}
