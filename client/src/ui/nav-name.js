// R5c: the account item in the bottom nav shows the first name only while it fits inside its own tab with a few
// pixels to spare; a longer name shows "Me" (the full name stays in the aria-label and the account menu).
export const NAV_NAME_FALLBACK = 'Me';
export const NAV_NAME_SPARE_PX = 6; // total breathing room kept between the label and its tab's edges

/** Pure: `measure(text)` returns a width in px; `tabWidth` is the nav item's width. */
export function navNameLabel(name, tabWidth, measure) {
  const text = String(name || '').trim();
  if (!text) return text;
  if (!(tabWidth > 0)) return text; // not laid out yet: unknown means show the name
  return measure(text) <= tabWidth - NAV_NAME_SPARE_PX ? text : NAV_NAME_FALLBACK;
}

let ctx = null;
/** Width of `text` in the nav label's own font (700 is the active weight, the widest). */
export function measureNavLabel(el, text) {
  if (!ctx) ctx = document.createElement('canvas').getContext('2d');
  const cs = getComputedStyle(el);
  ctx.font = `700 ${cs.fontSize} ${cs.fontFamily}`;
  return ctx.measureText(text).width;
}
