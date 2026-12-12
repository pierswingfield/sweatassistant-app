// Shared live spot picker. Only display coordinates change. Booking and preference
// logic still sees provider identifiers and original rows.
import { COPY, formatCopyText } from '../copy.js';
import { shortSlotLabels } from './cards.js';
import { chooseSpotSize, columnCount, hitPad, mountMapViewport, SPOT_PITCH_PX, SPOT_PX } from './map-viewport.js';
import {
  AISLE_STEPS, displayFrontSide, FRONT_BAR_PX, isMobileWidth, makeAxisCollapser, makeDisplayRotator,
  makeFrontBar, makeUniformFit, minSeparation, ROTATED_MIN_GAP_PX,
} from './spot-rotation.js';

// A staggered bank can use a much wider horizontal step than the tightest
// vertical pair. Compress only until every pair still has a full hit target
// between centres on at least one axis. Preserve a visibly wider aisle.
function compactColumns(slots) {
  const step = minSeparation(slots);
  let horizontal = Infinity;
  for (let i = 0; i < slots.length; i++) for (let j = i + 1; j < slots.length; j++) {
    const dx = Math.abs(slots[i].x - slots[j].x);
    if (dx > 0 && Math.abs(slots[i].y - slots[j].y) < step) horizontal = Math.min(horizontal, dx);
  }
  const scale = Number.isFinite(horizontal) ? step / horizontal : 1;
  const x = makeAxisCollapser(slots.map(s => s.x), AISLE_STEPS * step / scale);
  return p => ({ ...p, x: x(p.x) * scale, sourceY: p.y });
}

// Always decide orientation at the regular picker's pitch and width. A miniature
// preview can fit many more dots across than a picker can fit touch targets.
export function studioMapView(slots, {
  boxW = typeof window !== 'undefined' ? window.innerWidth - 32 : 340,
  mobile = isMobileWidth(), rotation = 0, front, xStretch, rowGroups,
} = {}) {
  const configured = mobile && [90, 180, 270].includes(Number(rotation)) ? Number(rotation) : 0;
  const view = (turn, transform) => {
    const displaySlots = slots.map(transform);
    const frontSide = displayFrontSide(front, turn);
    const pad = frontSide ? 10 + FRONT_BAR_PX : 10;
    const verticalRows = turn === 90 || turn === 270;
    const padRight = rowGroups && !verticalRows ? 36 : pad;
    return { displaySlots, transform, frontSide, turn, configured, verticalRows, pad, padRight };
  };
  const normal = view(configured, makeDisplayRotator(slots, configured, { xStretch }));
  if (!mobile || configured || slots.length < 2) return normal;
  const fits = ({ displaySlots, pad, padRight }) => {
    const xs = displaySlots.map(s => s.x);
    const span = Math.max(...xs) - Math.min(...xs);
    return span * SPOT_PITCH_PX / minSeparation(displaySlots) + SPOT_PX + pad + padRight <= boxW;
  };
  if (fits(normal)) return normal;
  const compact = view(0, compactColumns(slots));
  if (fits(compact)) return compact;
  const vertical = view(270, makeDisplayRotator(slots, 270));
  return fits(vertical) ? vertical : compact;
}

export function bookingMapLayout(slots, options) {
  const { boxW, mobile = isMobileWidth(), summary, rowGroups } = options;
  const view = studioMapView(slots, options);
  const { displaySlots, frontSide, pad, padRight, configured, turn, verticalRows } = view;
  const padY = rowGroups && verticalRows ? 36 : frontSide === 'top' || frontSide === 'bottom' ? 10 + FRONT_BAR_PX : 6;
  const xs = displaySlots.map(s => s.x);
  const spotSize = turn ? { spotPx: SPOT_PX, pitchPx: configured ? ROTATED_MIN_GAP_PX : SPOT_PITCH_PX }
    : chooseSpotSize({ cols: columnCount(displaySlots), availW: boxW - pad - padRight,
        widthUnits: Math.max(...xs) - Math.min(...xs), minNeighbourUnits: minSeparation(displaySlots) });
  const fitOptions = { boxW, pad, padY, padRight, lockWidth: !!configured || !!summary,
    rotated: !!configured, itemPx: spotSize.spotPx, minGapPx: spotSize.pitchPx, squareTargets: mobile };
  const boxH = summary ? 200 : mobile && !configured ? 0 : Math.max(340, new Set(slots.map(s => s.y)).size * 56);
  let fit = makeUniformFit(displaySlots, { ...fitOptions, boxH });
  if (!summary && boxH > fit.neededH) fit = makeUniformFit(displaySlots, { ...fitOptions, boxH: fit.neededH });
  return { ...view, fit, spotSize, initialMapHeight: summary ? Math.max(200, fit.neededH) : fit.neededH };
}

export function mountBookingMap(floorContainer, slots, objects, opts) {
  const boxW = Math.max(240, floorContainer.clientWidth || opts.boxW || 340);
  const layout = bookingMapLayout(slots, { ...opts, boxW });
  const { transform, frontSide, fit, spotSize, initialMapHeight } = layout;
  floorContainer.style.height = (opts.summary ? Math.min(initialMapHeight, 140) : initialMapHeight) + 'px';
  floorContainer.style.setProperty('--spot-hit-pad', hitPad(spotSize.spotPx, spotSize.pitchPx) + 'px');
  const floorGrid = document.createElement('div');
  floorGrid.id = 'app-floor-plan-grid';
  floorGrid.style.height = initialMapHeight + 'px';
  floorContainer.appendChild(floorGrid);
  if (fit.scrolls) {
    floorContainer.style.overflowX = 'auto';
    floorGrid.style.width = fit.boxWUsed + 'px';
    mountMapViewport({
      scroller: floorContainer, content: floorGrid,
      onZoom: z => { floorContainer.style.height = Math.ceil(initialMapHeight * z) + 'px'; },
      fitZoom: () => (floorContainer.clientWidth || boxW) / fit.boxWUsed,
    });
  }
  const frontBar = makeFrontBar(frontSide);
  if (frontBar) floorContainer.appendChild(frontBar);

  const shortLabels = shortSlotLabels(slots);
  const makeSpot = (slot, editable) => {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'app-spot' + (spotSize.spotPx > 32 ? ' app-spot--lg' : '');
    el.style.left = fit.xPct(slot.x) + '%';
    el.style.top = fit.yPct(slot.y) + '%';
    el.disabled = !editable;
    if (editable) el.classList.add('is-editable');
    const label = slot.label || String(slot.id);
    el.title = formatCopyText(COPY.timetable.seatTitle, { label });
    el.textContent = shortLabels.get(String(slot.id)) || label;
    return el;
  };
  const stages = objects.map(transform).map(obj => {
    const stage = document.createElement('div');
    stage.className = 'app-spot-object';
    stage.style.left = fit.xPct(obj.x) + '%';
    stage.style.top = fit.yPct(obj.y) + '%';
    stage.textContent = COPY.timetable.stage;
    return stage;
  });
  return { ...layout, floorGrid, floorContainer, makeSpot, resetGrid: () => floorGrid.replaceChildren(...stages) };
}
