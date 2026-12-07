// WN-25 (decision D12): the account nav item opens a small menu (Workout log, Favourites, Settings)
// on every tap. Above the bottom nav it grows UP out of the nav item's icon: the icons rise from it
// first, in a column centred on the nav icon's x, then the labels slide out to the left. Below the
// desktop top nav it scales and fades down. Reduced motion: a plain fade. While it is open the
// account item is `aria-expanded`, which also moves the glass nav lens onto it (nav-lens.js).
// Outside tap, Escape and Back close it and focus returns to the nav item.
// Back works because on mobile the open menu is a modal-nav layer (one level on the nav-controller
// back stack); this module never touches history itself.
import { isMobile, pushLayer } from './modal-nav.js';

export const ACCOUNT_MENU_ID = 'app-account-menu';
// Glyphs in the bottom-nav icon style: 24-unit box, 1.8 stroke, round caps and joins, no fill.
const GLYPHS = {
  'workout-log': '<path d="M6.5 7v10M17.5 7v10M3.5 9.5v5M20.5 9.5v5M6.5 12h11"/>',
  favourites: '<path d="M12 19.5s-7.5-4.4-7.5-10a4.2 4.2 0 0 1 7.5-2.6 4.2 4.2 0 0 1 7.5 2.6c0 5.6-7.5 10-7.5 10Z"/>',
  // Lucide/Feather-style gear: one closed outline of six rounded teeth plus the hub circle.
  settings: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
};
export function navGlyph(name) {
  return `<svg class="app-acct-glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${GLYPHS[name] || ''}</svg>`;
}
const ITEMS = [
  { tab: 'workout-log', label: 'Workout log' },
  { tab: 'favourites', label: 'Favourites' },
  { tab: 'settings', label: 'Settings' },
];
const GAP = 8;
const EDGE = 8;
const LEAVE_MS = 160;

let state = null; // { anchor, scrim, menu, layer, then, focusAnchor, onKey, onResize }

export function isAccountMenuOpen() { return !!state; }

/**
 * Pure placement: the menu's fixed position and transform origin for an anchor rect.
 * Bottom-half anchors (the bottom nav) open upwards, top-half anchors (desktop nav) downwards.
 * With `alignX` (the anchor icon's centre x) and `iconX` (the menu icons' centre x measured from the
 * menu's left edge), the menu's icon column sits exactly over the nav icon; otherwise the menu's right
 * edge follows the anchor's. Either way the menu stays EDGE px inside the viewport.
 */
export function placeMenu(rect, { width, height, vw, vh, alignX = null, iconX = null }) {
  const up = rect.top + rect.height / 2 > vh / 2;
  const want = alignX != null && iconX != null ? alignX - iconX : rect.right - width;
  const left = Math.max(EDGE, Math.min(want, vw - EDGE - width));
  const top = up ? rect.top - GAP - height : rect.bottom + GAP;
  const originX = Math.max(0, Math.min(width, (alignX ?? rect.left + rect.width / 2) - left));
  return { left, top: Math.max(EDGE, top), up, origin: `${Math.round(originX)}px ${up ? '100%' : '0'}` };
}

/** The nav item's icon (initials disc or glyph) whose centre the menu's icon column lines up with. */
function anchorIcon(anchor) {
  return anchor.querySelector('.app-account-initials, svg') || anchor;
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
      <span class="app-acct-label">${it.label}</span><span class="app-acct-ico">${navGlyph(it.tab)}</span></button>`).join('');
  scrim.appendChild(menu);
  document.body.appendChild(scrim);

  const r = anchor.getBoundingClientRect();
  const ir = anchorIcon(anchor).getBoundingClientRect();
  const ico = menu.querySelector('.app-acct-ico');
  // offsetLeft/offsetTop are relative to the fixed menu's padding box and ignore the entrance
  // transforms; clientLeft/clientTop add its border so they measure from the menu's outer edge.
  const icoLeft = ico ? menu.clientLeft + ico.offsetLeft : 0;
  const iconX = ico ? icoLeft + ico.offsetWidth / 2 : null;
  const pos = placeMenu(r, { width: menu.offsetWidth, height: menu.offsetHeight, vw: window.innerWidth, vh: window.innerHeight, alignX: ir.left + ir.width / 2, iconX });
  Object.assign(menu.style, { left: `${pos.left}px`, top: `${pos.top}px`, transformOrigin: pos.origin });
  menu.classList.toggle('app-acct-up', pos.up);
  if (pos.up && ico) {
    // The icon column the surface first grows as, and each icon's rise from the nav icon's centre.
    // Column = the icon plus the same padding on its left as it has on its right (clip inset from the left).
    const padR = menu.offsetWidth - (icoLeft + ico.offsetWidth);
    menu.style.setProperty('--acct-col', `${Math.max(0, icoLeft - padR)}px`);
    const navCy = ir.top + ir.height / 2;
    const list = items(menu);
    list.forEach((btn, i) => {
      const ic = btn.querySelector('.app-acct-ico');
      const cy = pos.top + menu.clientTop + ic.offsetTop + ic.offsetHeight / 2;
      btn.style.setProperty('--acct-rise', `${Math.round(navCy - cy)}px`);
      btn.style.setProperty('--acct-i', String(list.length - 1 - i)); // nearest the nav item first
    });
  }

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

  requestAnimationFrame(() => { if (state === s) { scrim.classList.add('open'); menu.classList.add('open'); } });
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
  s.menu.classList.remove('open');
  s.scrim.classList.remove('open');
  s.scrim.style.pointerEvents = 'none';
  setTimeout(() => s.scrim.remove(), LEAVE_MS);
  if (s.focusAnchor) { try { s.anchor.focus({ preventScroll: true }); } catch (_) { /* gone */ } }
  // A choice runs first (the chosen page marks the account item active) and the item stops being
  // expanded in the same task, so the nav lens stays on it; a plain close slides the lens back.
  const collapse = () => s.anchor.setAttribute('aria-expanded', 'false');
  if (s.then) setTimeout(() => { try { s.then(); } finally { collapse(); } }, 0);
  else collapse();
}
