// Liquid Glass nav: positions the selection "lens" behind the active bottom-nav tab.
// CSS only shows it under html.nav-glass; here we just publish --lens-x / --lens-w (transform + width animate).
// WN-25: while the account menu is open its nav item (aria-expanded) holds the lens; closing the menu
// without a choice lets it slide back to the active tab, and an account page keeps it there (active).

/** The bottom-nav button the lens sits under: an expanded menu's item, else the active tab. */
export function lensTarget(nav) {
  return nav.querySelector('.app-bottom-nav-btn[aria-expanded="true"]') || nav.querySelector('.app-bottom-nav-btn.active');
}

export const LENS_PAD = 12, LENS_MIN = 56, LENS_OVERHANG = 12;

/** Pure geometry: where the pill goes for a tab at (left, width) holding `content` px of icon/label. */
export function lensBox(left, width, content, navWidth) {
  const w = Math.min(Math.max(content + 2 * LENS_PAD, LENS_MIN), width + LENS_OVERHANG);
  const x = Math.max(0, Math.min(left + (width - w) / 2, navWidth - w));
  return { x, w };
}

/** The widest of a tab's children, measured on their text (not their possibly wider boxes). */
function contentWidth(btn) {
  let max = 0;
  for (const el of btn.children) {
    let w = el.getBoundingClientRect().width;
    if (el.tagName !== 'svg' && el.textContent) {
      const r = document.createRange();
      r.selectNodeContents(el);
      w = r.getBoundingClientRect().width;
    }
    if (w > max) max = w;
  }
  return max;
}

export function initNavLens() {
  const nav = document.querySelector('.app-bottom-nav');
  const lens = nav && nav.querySelector('.app-nav-lens');
  if (!nav || !lens) return;
  let first = true;
  const place = () => {
    const btn = lensTarget(nav);
    if (!btn || !btn.offsetWidth) { nav.style.setProperty('--lens-o', '0'); return; }
    if (first) { // no slide from 0 on the first placement
      lens.style.transition = 'none';
      requestAnimationFrame(() => requestAnimationFrame(() => { lens.style.transition = ''; }));
      first = false;
    }
    // R5c: the pill hugs the tab's content (icon or label, whichever is wider) with 12px each side, never narrower
    // than 56px, and may reach up to 12px past its tab (into the gaps) but stays inside the nav; centred on the tab.
    const { x, w } = lensBox(btn.offsetLeft, btn.offsetWidth, contentWidth(btn), nav.clientWidth);
    nav.style.setProperty('--lens-x', `${x}px`);
    nav.style.setProperty('--lens-w', `${w}px`);
    nav.style.setProperty('--lens-o', '1');
  };
  new MutationObserver(place).observe(nav, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'hidden', 'aria-expanded'] });
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(place).observe(nav);
  window.addEventListener('resize', place, { passive: true });
  place();
}
