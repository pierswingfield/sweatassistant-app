// WN-25 (decision D12): the account nav item opens a small menu (Workout log, Favourites, Settings)
// on every tap. It scales and fades from the nav item (above it in the mobile bottom nav, below it in
// the desktop top nav). Outside tap, Escape and Back close it and focus returns to the nav item.
// Back works because on mobile the open menu is a modal-nav layer (one level on the nav-controller
// back stack); this module never touches history itself.
import { icon } from './cards.js';
import { isMobile, pushLayer } from './modal-nav.js';

export const ACCOUNT_MENU_ID = 'app-account-menu';
const ITEMS = [
  { tab: 'workout-log', label: 'Workout log', icon: 'strength' },
  { tab: 'favourites', label: 'Favourites', icon: 'heart' },
  { tab: 'settings', label: 'Settings', icon: 'cog' },
];
const GAP = 8;
const EDGE = 8;
const LEAVE_MS = 220;

let state = null; // { anchor, scrim, menu, layer, then, focusAnchor, onKey, onResize }

export function isAccountMenuOpen() { return !!state; }

/**
 * Pure placement: the menu's fixed position and transform origin for an anchor rect.
 * Bottom-half anchors (the bottom nav) open upwards, top-half anchors (desktop nav) downwards; the
 * menu's right edge follows the anchor's, kept EDGE px inside the viewport.
 */
export function placeMenu(rect, { width, height, vw, vh }) {
  const up = rect.top + rect.height / 2 > vh / 2;
  const left = Math.max(EDGE, Math.min(rect.right - width, vw - EDGE - width));
  const top = up ? rect.top - GAP - height : rect.bottom + GAP;
  const originX = Math.max(0, Math.min(width, rect.left + rect.width / 2 - left));
  return { left, top: Math.max(EDGE, top), up, origin: `${Math.round(originX)}px ${up ? '100%' : '0'}` };
}

function items(menu) { return [...menu.querySelectorAll('[role="menuitem"]')]; }

function focusItem(menu, i) {
  const list = items(menu);
  if (!list.length) return;
  list[(i + list.length) % list.length].focus({ preventScroll: true });
}

/**
 * Open the menu from `anchor`. `current` is the account page showing (its item is marked), and
 * `onChoose(tab)` runs once the menu has closed and its back-stack level is gone.
 */
export function openAccountMenu(anchor, { current = null, onChoose } = {}) {
  if (state) { closeAccountMenu(); return; }
  const scrim = document.createElement('div');
  scrim.className = 'app-acct-scrim';
  const menu = document.createElement('div');
  menu.className = 'app-acct-menu';
  menu.id = ACCOUNT_MENU_ID;
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', 'Account');
  menu.innerHTML = ITEMS.map((it) => `<button type="button" role="menuitem" class="app-acct-item${it.tab === current ? ' is-current' : ''}" data-account-tab="${it.tab}"${it.tab === current ? ' aria-current="page"' : ''}>
      <span class="app-acct-ico">${icon(it.icon, 20)}</span><span class="app-acct-label">${it.label}</span></button>`).join('');
  scrim.appendChild(menu);
  document.body.appendChild(scrim);

  const r = anchor.getBoundingClientRect();
  const pos = placeMenu(r, { width: menu.offsetWidth, height: menu.offsetHeight, vw: window.innerWidth, vh: window.innerHeight });
  Object.assign(menu.style, { left: `${pos.left}px`, top: `${pos.top}px`, transformOrigin: pos.origin });
  menu.classList.toggle('app-acct-up', pos.up);

  const s = { anchor, scrim, menu, layer: null, then: null, focusAnchor: true };
  state = s;
  anchor.setAttribute('aria-expanded', 'true');

  // Outside tap: the scrim covers the page (and the nav item itself, so a second tap closes).
  scrim.addEventListener('click', (e) => { if (!menu.contains(e.target)) closeAccountMenu(); });
  menu.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-account-tab]');
    if (!btn) return;
    const tab = btn.getAttribute('data-account-tab');
    closeAccountMenu({ focusAnchor: false, then: () => onChoose?.(tab) });
  });
  s.onKey = (e) => {
    if (state !== s) return;
    const list = items(menu);
    const i = list.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeAccountMenu(); return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); focusItem(menu, i + 1); return; }
    if (e.key === 'ArrowUp') { e.preventDefault(); focusItem(menu, i < 0 ? -1 : i - 1); return; }
    if (e.key === 'Home') { e.preventDefault(); focusItem(menu, 0); return; }
    if (e.key === 'End') { e.preventDefault(); focusItem(menu, -1); return; }
    if (e.key === 'Tab') { e.preventDefault(); focusItem(menu, i + (e.shiftKey ? -1 : 1)); } // focus stays in the menu
  };
  document.addEventListener('keydown', s.onKey, true);
  s.onResize = () => closeAccountMenu({ focusAnchor: false });
  window.addEventListener('resize', s.onResize);

  // Mobile: a back-stack layer, so hardware/browser Back and the edge swipe close the menu.
  if (isMobile()) s.layer = pushLayer({ id: 'account-menu', onBack: () => finish(s) });

  requestAnimationFrame(() => { if (state === s) menu.classList.add('open'); });
  focusItem(menu, 0);
}

/** Close the menu. `then` runs after the close has settled (its back-stack level popped). */
export function closeAccountMenu({ focusAnchor = true, then = null } = {}) {
  const s = state;
  if (!s) return;
  s.focusAnchor = focusAnchor;
  s.then = then;
  if (s.layer) {
    const layer = s.layer;
    s.layer = null;
    layer.release(); // nav.back(): onBack -> finish(s) once the level is popped
    setTimeout(() => finish(s), 600); // safety net; finish is idempotent
    return;
  }
  finish(s);
}

function finish(s) {
  if (s.done) return;
  s.done = true;
  if (state === s) state = null;
  document.removeEventListener('keydown', s.onKey, true);
  window.removeEventListener('resize', s.onResize);
  s.anchor.setAttribute('aria-expanded', 'false');
  s.menu.classList.remove('open');
  s.scrim.style.pointerEvents = 'none';
  setTimeout(() => s.scrim.remove(), LEAVE_MS);
  if (s.focusAnchor) { try { s.anchor.focus({ preventScroll: true }); } catch (_) { /* gone */ } }
  if (s.then) setTimeout(s.then, 0);
}
