/* global __APP_BUILD_ID__ */
import { StrictMode, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App.jsx'
import AppErrorBoundary from './components/AppErrorBoundary.jsx'

const viewportMeta = document.querySelector('meta[name="viewport"]')
const defaultViewportContent = viewportMeta?.content
const textEntrySelector = 'input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="file"]):not([type="hidden"]), textarea, select, [contenteditable="true"]'

const isMobileTextEntry = (target) => {
  const isTouchDevice = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0
  return isTouchDevice && target instanceof Element && target.matches(textEntrySelector)
}

const updateViewportForPointer = (event) => {
  if (isMobileTextEntry(event.target) && viewportMeta && defaultViewportContent) {
    viewportMeta.content = `${defaultViewportContent}, maximum-scale=1, user-scalable=no`
    return
  }

  restoreViewportZoom()
}

const restoreViewportZoom = () => {
  window.requestAnimationFrame(() => {
    if (!isMobileTextEntry(document.activeElement) && viewportMeta && defaultViewportContent) {
      viewportMeta.content = defaultViewportContent
    }
  })
}

document.addEventListener('pointerdown', updateViewportForPointer, true)
document.addEventListener('focusin', updateViewportForPointer, true)
document.addEventListener('focusout', restoreViewportZoom, true)

// Service worker: caches the app shell + hashed assets so repeat visits are
// fast on poor connections. Only enabled in production builds.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').then((registration) => {
      // When a new worker takes over, reload once so users never sit on a
      // stale version. sessionStorage guard prevents reload loops.
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        try {
          if (sessionStorage.getItem('ochi-sw-reloaded')) return;
          sessionStorage.setItem('ochi-sw-reloaded', '1');
          window.location.reload();
        } catch { /* storage unavailable */ }
      });
      // Periodically check for a new worker while the tab is open.
      window.setInterval(() => registration.update().catch(() => {}), 60 * 60 * 1000);
    }).catch(() => { /* SW unsupported or blocked — app still works */ });
  });
}

// Deploys change hashed asset names but an already-open tab keeps running the
// old bundle forever. Poll the tiny version.json emitted at build time and
// reload once when it changes, so stale sessions pick up fixes.
const checkForNewBuild = async () => {
  try {
    const response = await fetch('/version.json', { cache: 'no-store' });
    if (!response.ok) return;
    const { build } = await response.json();
    if (!build || build === __APP_BUILD_ID__) return;
    try {
      if (sessionStorage.getItem('ochi-build-reloaded')) return;
      sessionStorage.setItem('ochi-build-reloaded', '1');
    } catch { /* storage unavailable */ }
    window.location.reload();
  } catch { /* offline or missing file — ignore */ }
};
if (import.meta.env.PROD) {
  window.setInterval(checkForNewBuild, 5 * 60 * 1000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) checkForNewBuild();
  });
}

createRoot(document.getElementById('root')).render(
  createElement(
    StrictMode,
    null,
    createElement(BrowserRouter, null, createElement(AppErrorBoundary, null, createElement(App, null))),
  ),
)
