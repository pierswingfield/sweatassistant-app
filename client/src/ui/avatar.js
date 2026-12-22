// THE instructor avatar: card rows, mobile rows, home cards, filter rows and the expanded profile.
// The initial is always painted; a photo is layered over it and only shown once it has loaded, so a
// missing, slow or broken photo never shows a broken-image glyph or alt text. Listeners are delegated
// from the document (the CSP blocks inline handlers).
import { escapeHtml } from '../escape-html.js';
import { safeImageUrl } from './safe-url.js';

// URLs that have already loaded once this session. A re-render replaces the <img> elements, and a fresh
// element with async decode / lazy loading paints blank for a frame even from the HTTP cache (the flash
// seen when returning to the timetable). Known-loaded URLs are emitted eager, synchronous and visible.
const loadedUrls = new Set();

export function avatarInitial(name) {
  const first = Array.from(String(name || '').trim())[0]?.toUpperCase() || '';
  return /^[\p{L}\p{N}]$/u.test(first) ? first : '?';
}

/** Avatar markup. `initial` overrides the one derived from `name`; an unsafe or empty `url` gives initial only. */
export function avatarMarkup({ name = '', url = '', initial = '', cls = 'ab-card-avatar', size = 52, lazy = false } = {}) {
  const src = safeImageUrl(url);
  const warm = !!src && loadedUrls.has(src);
  const img = src
    ? `<img src="${escapeHtml(src)}" alt="" data-avatar-img decoding="${warm ? 'sync' : 'async'}"${lazy && !warm ? ' loading="lazy"' : ''} width="${size}" height="${size}">`
    : '';
  return `<span class="${escapeHtml(cls)} app-avatar${warm ? ' is-loaded' : ''}" aria-hidden="true">`
    + `<span class="app-avatar-initial">${escapeHtml(initial || avatarInitial(name))}</span>${img}</span>`;
}

const isAvatarImg = (el) => el?.tagName === 'IMG' && el.hasAttribute('data-avatar-img');

function markLoaded(image) {
  loadedUrls.add(image.getAttribute('src'));
  image.parentElement?.classList.add('is-loaded');
}

if (typeof document !== 'undefined') {
  // Capture phase: image load/error events do not bubble.
  document.addEventListener('load', (event) => {
    if (isAvatarImg(event.target)) markLoaded(event.target);
  }, true);

  // A card built off-document can finish loading before it is inserted, and that `load` never reaches
  // the document listener: catch it on insertion.
  new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        if (node.nodeType !== 1) continue;
        node.querySelectorAll('img[data-avatar-img]').forEach((image) => { if (image.complete && image.naturalWidth > 0) markLoaded(image); });
      }
    }
  }).observe(document.documentElement, { childList: true, subtree: true });

  // F-15: proxy failures deliberately remain private to the app. Never retry a provider URL from the
  // client; drop the failed image and keep the initial underneath it.
  document.addEventListener('error', (event) => {
    const image = event.target;
    if (!isAvatarImg(image)) return;
    // Proxy 503/429 are transient (img error events expose no status): retry the same same-origin URL
    // once after a short delay. The initial stays visible meanwhile.
    const src = image.getAttribute('src') || '';
    if (src.startsWith('/api/instructor-photo/') && !image.dataset.avatarRetried) {
      image.dataset.avatarRetried = '1';
      // Distinct URL: re-assigning an identical src is not reliably a re-fetch on iOS WebKit.
      setTimeout(() => { if (image.isConnected) image.setAttribute('src', `${src}${src.includes('?') ? '&' : '?'}r=1`); }, 3500);
      return;
    }
    image.remove();
  }, true);
}
