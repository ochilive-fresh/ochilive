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

createRoot(document.getElementById('root')).render(
  createElement(
    StrictMode,
    null,
    createElement(BrowserRouter, null, createElement(AppErrorBoundary, null, createElement(App, null))),
  ),
)
