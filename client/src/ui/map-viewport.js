// Pan, zoom and minimap for a crowded spot map (DESIGN.proposed 3.11 "Crowded rooms", owner decision D12).
// Shared by both floor-plan renderers: spotmap.js (pixel layout, `.app-floor` inside `.app-floor-scroll`)
// and the timetable booking page (percentage layout, `#app-floor-plan-grid` inside its container).
// A room that cannot fit at its natural spot size keeps that size and pans; this adds the 28px edge fades,
// a tools row (96 x 36 minimap + zoom out / zoom in) and two-finger pinch. No sentence explains them.

import { COPY } from '../copy.js';
import { icon } from './cards.js';

/** Visual spot size and the pitch that gives each spot a 44px hit area without overlap (D12). */
export const SPOT_PX = 32;
export const SPOT_PITCH_PX = 44;
/** Few-column rooms: 48px spots with 24px gaps (square grid). */
export const SPOT_LG_PX = 48;
export const SPOT_LG_PITCH_PX = 72;
/** At most this many columns may use the 48px size, and only when the room still fits the width. */
export const SPOT_LG_MAX_COLS = 5;

export const ZOOM_MAX = 2;
export const ZOOM_STEP = 1.25;

/** Distinct column count of a set of display points (positions within half a unit share a column). */
export function columnCount(points) {
  const xs = [...new Set(points.map((p) => Math.round(Number(p.x) * 2) / 2))];
  return xs.length;
}

/**
 * Size is chosen per room, never per spot: 48px when the room has few columns and fits at the 72px pitch,
 * otherwise 32px at the 44px pitch. Rotated (width-locked) maps always use 32px.
 */
export function chooseSpotSize({ cols, rotated = false, availW, widthUnits, minNeighbourUnits }) {
  if (!rotated && cols > 0 && cols <= SPOT_LG_MAX_COLS && minNeighbourUnits > 0) {
    const needW = (widthUnits / minNeighbourUnits) * SPOT_LG_PITCH_PX + SPOT_LG_PX;
    if (needW <= availW) return { spotPx: SPOT_LG_PX, pitchPx: SPOT_LG_PITCH_PX };
  }
  return { spotPx: SPOT_PX, pitchPx: SPOT_PITCH_PX };
}

/** Hit-area pad around a spot so neighbouring 44px boxes tile without overlap: (pitch - spot) / 2, capped at 6. */
export function hitPad(spotPx, pitchPx) {
  const need = Math.max(0, (44 - spotPx) / 2);
  return Math.max(0, Math.min(need, (pitchPx - spotPx) / 2));
}

/** Which edges have more room beyond them (scroll offsets of the viewport). */
export function viewportEdges({ scrollLeft, scrollTop, clientWidth, clientHeight, scrollWidth, scrollHeight }) {
  return {
    left: scrollLeft > 1,
    right: scrollLeft + clientWidth < scrollWidth - 1,
    top: scrollTop > 1,
    bottom: scrollTop + clientHeight < scrollHeight - 1,
  };
}

/** The visible window as fractions of the content (for the minimap frame). */
export function viewportFrame({ scrollLeft, scrollTop, clientWidth, clientHeight, scrollWidth, scrollHeight }) {
  const sw = Math.max(1, scrollWidth), sh = Math.max(1, scrollHeight);
  return {
    x: Math.max(0, scrollLeft / sw), y: Math.max(0, scrollTop / sh),
    w: Math.min(1, clientWidth / sw), h: Math.min(1, clientHeight / sh),
  };
}

/**
 * The legend: open, taken and selected only (owner, round 3). Unavailable and current-booking spots are
 * drawn on the map but not listed; preferred spots are never marked.
 */
export function spotLegendHtml() {
  const e = COPY.spotMapEditor;
  const item = (cls, text) => `<span class="app-spot-legend-item"><i class="app-spot-legend-key ${cls}" aria-hidden="true"></i>${text}</span>`;
  return `<div class="app-spot-legend" role="group" aria-label="${e.legendLabel}">${item('is-available', e.legendOpen)}${item('is-occupied', e.legendTaken)}${item('is-selected', e.legendSelected)}</div>`;
}

export function clampZoom(z, min) { return Math.max(min, Math.min(ZOOM_MAX, z)); }

/**
 * Wrap `scroller` (the element that overflows) with fades and put a tools row above it.
 * @param {object} o
 * @param {HTMLElement} o.scroller  overflow:auto element holding the map
 * @param {HTMLElement} o.content   the map itself (zoomed with CSS `zoom`)
 * @param {(z:number) => void} [o.onZoom]  renderer hook after the zoom changes (resize a fixed-height box)
 * @param {() => number} [o.fitZoom]  zoom at which the whole map fits the width (the zoom-out floor)
 * @returns {{ refresh: () => void, setZoom: (z:number) => void, zoom: () => number }}
 */
export function mountMapViewport({ scroller, content, onZoom = null, fitZoom = null }) {
  const parent = scroller.parentNode;
  let wrap = scroller.closest('.app-map-viewport');
  if (!wrap) {
    wrap = document.createElement('div');
    wrap.className = 'app-map-viewport';
    parent.insertBefore(wrap, scroller);
    wrap.appendChild(scroller);
  }
  wrap.setAttribute('data-no-swipe-back', '');
  wrap.querySelectorAll(':scope > .app-map-fade').forEach((n) => n.remove());
  for (const side of ['left', 'right', 'top', 'bottom']) {
    const f = document.createElement('div');
    f.className = `app-map-fade app-map-fade--${side}`;
    f.setAttribute('aria-hidden', 'true');
    wrap.appendChild(f);
  }

  let tools = wrap.previousElementSibling?.classList?.contains('app-map-tools') ? wrap.previousElementSibling : null;
  if (!tools) {
    tools = document.createElement('div');
    tools.className = 'app-map-tools';
    wrap.parentNode.insertBefore(tools, wrap);
  }
  tools.innerHTML = `<div class="app-minimap" aria-hidden="true"><div class="app-minimap-frame"></div></div>`
    + `<span class="app-map-tools-gap"></span>`
    + `<button type="button" class="app-btn app-btn--icon app-btn--ghost app-map-zoom" data-zoom="out" aria-label="${COPY.spotMapEditor.zoomOut}">${icon('minus', 20)}</button>`
    + `<button type="button" class="app-btn app-btn--icon app-btn--ghost app-map-zoom" data-zoom="in" aria-label="${COPY.spotMapEditor.zoomIn}">${icon('plus', 20)}</button>`;
  const mini = tools.querySelector('.app-minimap');
  const frame = tools.querySelector('.app-minimap-frame');
  const btnOut = tools.querySelector('[data-zoom="out"]');
  const btnIn = tools.querySelector('[data-zoom="in"]');

  let zoom = Number(content.style.zoom) || 1;
  const minZoom = () => Math.min(1, Math.max(0.5, typeof fitZoom === 'function' ? fitZoom() : 0.5));

  const paintMinimap = () => {
    mini.querySelectorAll('.app-minimap-dot').forEach((n) => n.remove());
    const cw = content.offsetWidth || 1, ch = content.offsetHeight || 1;
    const W = mini.clientWidth || 96, H = mini.clientHeight || 36;
    const k = Math.min(W / cw, H / ch);
    const ox = (W - cw * k) / 2, oy = (H - ch * k) / 2;
    mini.dataset.k = String(k);
    content.querySelectorAll('.app-spot').forEach((s) => {
      const d = document.createElement('i');
      d.className = 'app-minimap-dot' + (s.classList.contains('is-selected') || s.classList.contains('is-chosen') ? ' is-pick' : '');
      d.style.left = `${ox + s.offsetLeft * k}px`;
      d.style.top = `${oy + s.offsetTop * k}px`;
      mini.appendChild(d);
    });
    const f = viewportFrame(scroller);
    frame.style.left = `${ox + f.x * cw * k}px`;
    frame.style.top = `${oy + f.y * ch * k}px`;
    frame.style.width = `${f.w * cw * k}px`;
    frame.style.height = `${f.h * ch * k}px`;
  };
  const paintEdges = () => {
    const e = viewportEdges(scroller);
    for (const side of ['left', 'right', 'top', 'bottom']) wrap.classList.toggle(`has-more-${side}`, e[side]);
  };
  const refresh = () => {
    paintEdges();
    paintMinimap();
    btnOut.disabled = zoom <= minZoom() + 1e-3;
    btnIn.disabled = zoom >= ZOOM_MAX - 1e-3;
  };
  const setZoom = (next, focus = null) => {
    const z = clampZoom(next, minZoom());
    if (Math.abs(z - zoom) < 1e-3) { refresh(); return; }
    // Keep the point under the focus (or the centre) in place while the size changes.
    const fx = focus ? focus.x : scroller.clientWidth / 2, fy = focus ? focus.y : scroller.clientHeight / 2;
    const cx = (scroller.scrollLeft + fx) / zoom, cy = (scroller.scrollTop + fy) / zoom;
    zoom = z;
    content.style.zoom = String(z);
    onZoom?.(z);
    scroller.scrollLeft = cx * z - fx;
    scroller.scrollTop = cy * z - fy;
    refresh();
  };
  btnOut.onclick = () => setZoom(zoom / ZOOM_STEP);
  btnIn.onclick = () => setZoom(zoom * ZOOM_STEP);

  if (!scroller.__mapViewportWired) {
    scroller.__mapViewportWired = true;
    scroller.addEventListener('scroll', () => scroller.__mapViewport?.refresh(), { passive: true });
    // Two-finger pinch. One finger keeps native panning (touch-action pan-x pan-y in CSS).
    const pts = new Map();
    let pinch = null;
    const dist = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y) || 1; };
    const mid = () => { const [a, b] = [...pts.values()]; const r = scroller.getBoundingClientRect(); return { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top }; };
    scroller.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch') return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2) pinch = { d: dist(), z: scroller.__mapViewport?.zoom() || 1 };
    });
    scroller.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pts.size === 2) { e.preventDefault(); scroller.__mapViewport?.setZoom(pinch.z * dist() / pinch.d, mid()); }
    });
    const end = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; };
    scroller.addEventListener('pointerup', end);
    scroller.addEventListener('pointercancel', end);
  }
  const api = { refresh, setZoom, zoom: () => zoom };
  scroller.__mapViewport = api;
  requestAnimationFrame(refresh);
  return api;
}

/** Remove the viewport chrome when a re-render finds the room fits again. */
export function unmountMapViewport(scroller) {
  const wrap = scroller?.closest?.('.app-map-viewport');
  if (!wrap) return;
  const tools = wrap.previousElementSibling;
  if (tools?.classList.contains('app-map-tools')) tools.remove();
  wrap.parentNode.insertBefore(scroller, wrap);
  wrap.remove();
  scroller.__mapViewport = null;
}
