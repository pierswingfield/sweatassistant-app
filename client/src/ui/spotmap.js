import { shortSlotLabels, escapeHtml } from './cards';
import { resolveSpotLabels } from './spot-labels.js';
import { makeDisplayRotator, chooseMapScale, minSeparation, ROTATED_MIN_GAP_PX, displayFrontSide, makeFrontBar, FRONT_BAR_PX } from './spot-rotation.js';
import { COPY, formatCopyText } from '../copy.js';
import { chooseSpotSize, columnCount, hitPad, mountMapViewport, unmountMapViewport, spotLegendHtml } from './map-viewport.js';
// Shared preferred-spot-map editor.
//
// One studio has ONE shared preferred spot map (`studioPreferences[studioId]`)
// that is the single source of truth for quick-book, auto-book, and auto-upgrade.
// This renderer is reused everywhere the map is edited so behaviour stays identical.
//
// Data contract (WP-C5): `layoutSlots` is a NormalizedSlot[] and
// `options.layoutObjects` a NormalizedLayoutObject[], both straight from the
// provider adapter — never a raw CodexFit/MarianaTek shape. Slot ids arrive as
// strings and are compared as numbers here, matching how preferred-spot maps
// are persisted (`preferredSlots: number[]`); both providers' spot ids are
// numeric, so the coercion is lossless (see PROGRESS.md Open Questions if a
// future provider ever uses non-numeric ids).
//
// renderStudioFloorPlan(container, layoutSlots, initialSlots, initialRows, onSave, options)
//   onSave(selectedSlots, selectedRows, container) — called when the user saves.
//   options.saveLabel     — text for the primary save button (default "Save Defaults").
//   options.bannerHtml    — optional HTML shown above the floor plan (e.g. shared-map notice).
//   options.bannerHtmlEdit — optional HTML that replaces bannerHtml once the user enters
//                            edit mode (only used when readOnly is set).
//   options.extraControlsHtml — optional HTML inserted just above the action buttons
//                               (e.g. a per-entry toggle). Read it back in onSave via the
//                               container reference.
//   options.onDisable     — optional callback for a disable button.
//   options.disableLabel  — text for the disable button (shown if onDisable is provided).
//   options.readOnly      — when true, the map starts locked (slots not clickable, no row
//                            +/- buttons) and a wide edit button is shown beneath the map.
//                            Clicking it unlocks editing.
//   options.editLabel     — text for the unlock button shown in read-only mode.
//   options.rowGroups     — true only when the studio offers the whole-row preference
//                            (see studioHasRowGroups); default false hides the row buttons.
//   options.hideClear     — when true, the "Clear Defaults" action button is omitted.

/**
 * The ONE place that decides whether a studio offers the whole-row preference
 * ("row group" selector). Gym policy flows from gyms.config spotMap.rowGroupStudios
 * through the normalized studio's `rowGroups` flag. Default OFF: an unknown
 * studio, a stub, or a missing flag all mean no row selector. Stored
 * `preferredRows` are kept untouched either way.
 */
export function studioHasRowGroups(studio) {
  return !!studio && studio.rowGroups === true;
}

/**
 * Whether the row +/- buttons render. Shared by this renderer and the
 * timetable booking modal's own floor plan, so the rule lives in one function.
 * @param {{rowGroups:boolean, rowCount:number, editing:boolean}} o
 */
export function rowSelectorVisible({ rowGroups, rowCount, editing }) {
  return rowGroups === true && !!editing && rowCount > 1;
}

/**
 * Canonical in-editor key for a slot id. Normalized ids are STRINGS and not all of them are numeric
 * (MarianaTek spot ids like "mock-bag-1"), so `Number(id)` turns them into NaN and every such spot
 * collapses onto one value. Canonical numeric ids stay numbers, because saved preferences are
 * `number[]` for Psycle and the saved shape must not change; everything else stays a string.
 */
export function slotKey(id) {
  const n = Number(id);
  return Number.isFinite(n) && String(n) === String(id).trim() ? n : String(id);
}

export function renderStudioFloorPlan(container, layoutSlots, initialSlots, initialRows, onSave, options = {}) {
  let justPicked = null;
  const {
    saveLabel = COPY.spotMapEditor.saveDefaults,
    bannerHtml = '',
    bannerHtmlEdit = '',
    extraControlsHtml = '',
    onDisable = null,
    disableLabel = COPY.spotMapEditor.disable,
    readOnly = false,
    editLabel = COPY.spotMapEditor.editPreferredSpots,
    spotNoun = null,           // the studio's word for a place in class; null = the neutral default
    hideClear = false,
    rowGroups = false,
    layoutObjects = [],
    availableSlots = null,
    currentSlotId = null,
    // Live-reservation views can annotate slots without turning those slots
    // into preference priorities. Values: self | guest. Occupied-but-unowned
    // slots remain the existing neutral unavailable state.
    slotStates = null,
    selectionLimit = Infinity,
    hideSummary = false,
    hideActions = false,        // caller supplies its own footer actions (Step A page)
    onSelectionChange = null,   // (slots, rows) after every render; drives an external Save button
    hideEditHint = false,
    aboveMap = null,   // () => Node: mobile booking context (helper + class card) placed directly above the map
    mobileRotation = 0,
    xStretch = 1,      // display-x multiplier for a rotated map (gym config), 1 = none
    front = null,      // side of the room that is the front, ORIGINAL orientation (gym config); drawn with the same rotation
    onSpotTap = null,  // called after a genuine spot tap, before selection rerenders
    selectionTone = null, // 'guest': selected spot uses the guest (info) colour so it matches the map key
    clearBelowMap = false, // Step A editor: a "Clear selection" button under the map (draft only)
  } = options;

  // In read-only mode the map starts locked until the user clicks the edit button.
  let editing = !readOnly;
  let pan = { left: 0, top: 0 };
  let zoom = 1; // crowded rooms: survives re-renders like the pan offset
  let suppressSpotClick = false;

  const initialKeys = [...initialSlots].map(slotKey);
  const selectedSlots = [...initialKeys];
  const availableKeys = Array.isArray(availableSlots) ? availableSlots.map(slotKey) : [];
  // A studio without row groups neither shows nor applies stored rows; saving
  // drops them (they were never settable there), so nothing invisible lingers.
  const seedRows = rowGroups ? initialRows : [];
  const selectedRows = new Set(seedRows);

  const mapChanged = () => {
    if (selectedSlots.length !== initialKeys.length) return true;
    if (selectedSlots.some((id, i) => id !== initialKeys[i])) return true;
    if (selectedRows.size !== seedRows.length) return true;
    for (const r of selectedRows) if (!seedRows.includes(r)) return true;
    return false;
  };

  // Lets the mobile page shell (modal-nav) ask whether closing would discard a change.
  container.setAttribute('data-spotmap-root', '');
  container.__isDirty = mapChanged;
  container.__getSelection = () => ({ slots: [...selectedSlots], rows: [...selectedRows] });

  const isMobile = window.matchMedia('(max-width: 768px)').matches;
  const rotation = isMobile && [0, 90, 180, 270].includes(Number(mobileRotation)) ? Number(mobileRotation) : 0;
  // Rotate coordinates about the layout bounds, never the map or its labels.
  // Booking geometry remains provider-normalized; this is display-only.
  const frontSide = displayFrontSide(front, rotation);
  const rotatePoint = makeDisplayRotator([...layoutSlots, ...layoutObjects], rotation, { xStretch });
  const viewSlots = layoutSlots.map(rotatePoint);
  const viewObjects = layoutObjects.map(rotatePoint);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  [...viewSlots, ...viewObjects].forEach(s => {
    if (s.x < minX) minX = s.x;
    if (s.x > maxX) maxX = s.x;
    if (s.y < minY) minY = s.y;
    if (s.y > maxY) maxY = s.y;
  });
  const widthRange = maxX - minX || 1;
  const heightRange = maxY - minY || 1;
  // Short labels ("27" rather than "Bike 27") — see shortSlotLabels. The full
  // label stays in each square's tooltip and in the caption above the map.
  const shortLabels = shortSlotLabels(layoutSlots);
  const rowYs = [...new Set(layoutSlots.map(s => s.y))].sort((a, b) => a - b);
  const slotsByRow = new Map();
  rowYs.forEach(y => { slotsByRow.set(y, viewSlots.filter(s => s.sourceY === y)); });

  // --- Floor-plan geometry (pixel-based to guarantee minimum gaps) ---
  // D12: 32px spots at a 44px pitch (each spot keeps a 44px hit area without overlap); a room with few
  // columns that fits at 72px uses 48px spots. Rotated (width-locked) maps keep 32px at their compact gap.
  // Chosen per room in render(), once the scroll box width is known.
  let SLOT_SIZE = 32;
  let MIN_GAP = rotation !== 0 ? ROTATED_MIN_GAP_PX : 44;
  const EDGE_PAD = Math.max(isMobile && rotation === 0 ? 4 : 14, frontSide ? FRONT_BAR_PX + 4 : 0);  // unrotated mobile maps use the usable grid width
  // Smallest centre-to-centre distance between any two slots, in coordinate units.
  // Ride studios stagger alternate rows, so two slots can share a near-identical X
  // while sitting in different rows (far apart in 2D). Measuring true 2D nearest-
  // neighbour distance — not per-axis spacing — stops that half-bike X stagger from
  // being mistaken for an adjacent-seat gap and blowing the scale up (which made the
  // floor render thousands of px wide and spill past the card).
  let minNeighbourDist = Infinity;
  if (rotation !== 0) minNeighbourDist = minSeparation(viewSlots); // compacted: no-overlap guarantee on both axes
  else for (let i = 0; i < viewSlots.length; i++) {
    for (let j = i + 1; j < viewSlots.length; j++) {
      const d = Math.hypot(viewSlots[i].x - viewSlots[j].x, viewSlots[i].y - viewSlots[j].y);
      if (d > 0 && d < minNeighbourDist) minNeighbourDist = d;
    }
  }
  if (!isFinite(minNeighbourDist) || minNeighbourDist <= 0) minNeighbourDist = 1;
  // Pixels per coordinate unit so the closest pair of slots keeps MIN_GAP between
  // centres (>= SLOT_SIZE, so adjacent 28px slots never overlap).
  let minGapScale = MIN_GAP / minNeighbourDist;
  const cols = columnCount(viewSlots);

  const render = () => {
    container.innerHTML = '';

    // Optional banner (e.g. shared-map notice). Swaps to the edit-mode banner once unlocked.
    const activeBanner = editing && bannerHtmlEdit ? bannerHtmlEdit : bannerHtml;
    if (activeBanner) {
      const banner = document.createElement('div');
      banner.innerHTML = activeBanner;
      container.appendChild(banner);
    }

    // Summary line
    const summary = document.createElement('div');
    summary.style.cssText = 'font-size:12px;margin-bottom:10px;min-height:16px;';
    const { labels: spotLabels, unresolved: unresolvedSpots } = resolveSpotLabels(selectedSlots, layoutSlots, {
      sameId: (slotId, id) => slotKey(slotId) === id,
    });
    const rowLabels = Array.from(selectedRows).map(y => rowYs.indexOf(y)).filter(idx => idx >= 0).map(idx => String(idx + 1));
    if (spotLabels.length === 0 && rowLabels.length === 0 && unresolvedSpots === 0) {
      summary.innerHTML = `<span style="color:var(--text-tertiary);font-style:italic;">${COPY.spotMapEditor.noneSelected}</span>`;
    } else {
      const fmt = (labels, noun) => {
        const shown = labels.slice(0, 3);
        const rest = labels.length > 3 ? ` <span style="color:var(--text-tertiary);">${formatCopyText(COPY.spotMapEditor.moreCount, { count: labels.length - 3 })}</span>` : '';
        return `<span style="color:var(--text-secondary);font-size:12px;">${noun}</span> <span style="color:var(--text);font-weight:700;">${shown.map(escapeHtml).join(', ')}</span>${rest}`;
      };
      const parts = [];
      if (spotLabels.length > 0) parts.push(fmt(spotLabels, COPY.spotMapEditor.spots));
      if (unresolvedSpots > 0) parts.push(`<span style="color:var(--text);font-weight:700;">${unresolvedSpots}</span> <span style="color:var(--text-secondary);font-size:12px;">${COPY.spotMapEditor.spots}${spotLabels.length ? ' more' : ''}</span>`);
      if (rowLabels.length > 0) parts.push(fmt(rowLabels, COPY.spotMapEditor.rows));
      const sep = ' <span style="color:var(--text-tertiary);margin:0 4px;">›</span> ';
      summary.innerHTML = `<span style="color:var(--text-secondary);font-size:12px;margin-right:6px;">${COPY.spotMapEditor.preferred}</span>${parts.join(sep)}`;
    }
    if (!hideSummary) container.appendChild(summary);

    if (typeof aboveMap === 'function') { const n = aboveMap(); if (n) container.appendChild(n); }

    // --- Floor plan ---
    // Pixel-based layout: the scale fills the available width but never drops below
    // the min-gap scale, so adjacent slots always keep >= MIN_GAP px between centres
    // (no overlap). When the min-gap width exceeds the viewport the map pans.
    const scroll = document.createElement('div');
    scroll.className = 'app-floor-scroll';
    // A rotated map is compact enough to show whole: the page scrolls, not an inner box.
    if (rotation !== 0) scroll.style.setProperty('max-height', 'none', 'important');
    scroll.addEventListener('scroll', () => { pan = { left: scroll.scrollLeft, top: scroll.scrollTop }; }, { passive: true });
    container.appendChild(scroll);
    requestAnimationFrame(() => { scroll.scrollLeft = pan.left; scroll.scrollTop = pan.top; }); // append now to measure its real width (CSS breakout on mobile)

    // Reserve a lane on the right for the row +/- buttons so they sit beside the
    // slot field rather than on top of the rightmost slot column (which hid them).
    const ROW_BTN = 26;
    const hasRowButtons = rowSelectorVisible({ rowGroups, rowCount: rowYs.length, editing });
    const rowLaneW = hasRowButtons ? ROW_BTN + 8 : 0;

    const availW = scroll.clientWidth || (window.innerWidth - 80);
    ({ spotPx: SLOT_SIZE, pitchPx: MIN_GAP } = rotation !== 0
      ? { spotPx: 32, pitchPx: ROTATED_MIN_GAP_PX }
      : chooseSpotSize({ cols, availW: availW - EDGE_PAD * 2 - rowLaneW, widthUnits: widthRange, minNeighbourUnits: minNeighbourDist }));
    minGapScale = MIN_GAP / minNeighbourDist;
    // Mirror .app-floor-scroll's max-height (min(60vh, 460px)) so we can fit
    // the map within the box's height too, not just its width.
    const availH = Math.min(window.innerHeight * 0.6, 460);
    const fillScaleW = widthRange > 0 ? (availW - (container.closest('.app-page') ? 2 : 0) - SLOT_SIZE - EDGE_PAD * 2 - rowLaneW) / widthRange : minGapScale;
    const fillScaleH = heightRange > 0 ? (availH - SLOT_SIZE - EDGE_PAD * 2 - 2) / heightRange : minGapScale;
    // ONE uniform scale for both axes (aspect ratio and relative geometry preserved): contain the map in the
    // available box, but never below the min-gap scale so 28px spots never overlap (the map pans instead).
    // Independent per-axis scales used to stretch a rotated (tall) map: the rotated Y range is tiny steps
    // of the original X, so the "min vertical gap" rule blew the Y scale up 6x and spread spots apart.
    // Rotated (vertical) maps are locked to the available width (fit to width, no x-scroll); unrotated maps keep
    // the minimum spot size and scroll horizontally when wider than the box (chooseMapScale).
    const { scale } = chooseMapScale({ rotated: rotation !== 0, fillScale: rotation !== 0 ? fillScaleW : Math.min(fillScaleW, fillScaleH), minGapScale });
    const scaleX = scale;
    const scaleY = scale;

    const floorW = Math.ceil(widthRange * scaleX + SLOT_SIZE + EDGE_PAD * 2 + rowLaneW);
    const floorH = Math.ceil(heightRange * scaleY + SLOT_SIZE + EDGE_PAD * 2);

    const floor = document.createElement('div');
    floor.className = 'app-floor';
    floor.style.width = floorW + 'px';
    floor.style.height = floorH + 'px';
    floor.style.setProperty('--spot-hit-pad', `${hitPad(SLOT_SIZE, MIN_GAP)}px`);
    // Centre a floor narrower than its box (a rotated, tall map); a wider one still pans from the left.
    floor.style.setProperty('margin-left', 'auto', 'important');
    floor.style.setProperty('margin-right', 'auto', 'important');
    const frontBar = makeFrontBar(frontSide);
    if (frontBar) floor.appendChild(frontBar);
    scroll.appendChild(floor);

    const pxX = x => (x - minX) * scaleX + EDGE_PAD + SLOT_SIZE / 2;
    const pxY = y => (y - minY) * scaleY + EDGE_PAD + SLOT_SIZE / 2;

    // Row backdrops
    selectedRows.forEach(y => {
      const rowSlots = slotsByRow.get(y) || [];
      if (rowSlots.length === 0) return;
      const minXinRow = Math.min(...rowSlots.map(s => s.x));
      const maxXinRow = Math.max(...rowSlots.map(s => s.x));
      const minYinRow = Math.min(...rowSlots.map(s => s.y));
      const maxYinRow = Math.max(...rowSlots.map(s => s.y));
      const backdrop = document.createElement('div');
      backdrop.className = 'app-spot-rowband';
      backdrop.style.cssText = `left:${pxX(minXinRow) - SLOT_SIZE / 2}px;top:${pxY(minYinRow) - SLOT_SIZE / 2}px;width:${(maxXinRow - minXinRow) * scaleX + SLOT_SIZE}px;height:${(maxYinRow - minYinRow) * scaleY + SLOT_SIZE}px;`;
      floor.appendChild(backdrop);
    });

    // Slots
    viewSlots.forEach(slot => {
      const slotId = slotKey(slot.id);
      const priority = selectedSlots.indexOf(slotId) + 1;
      const inRow = selectedRows.has(slot.sourceY);
      const label = slot.label || String(slotId);
      const short = shortLabels.get(String(slot.id)) || label;

      const hasAvailability = !!availableSlots;
      const isAvailable = !hasAvailability || availableKeys.includes(slotId);
      const isCurrent = currentSlotId !== null && slotKey(currentSlotId) === slotId;
      const reservationState = slotStates instanceof Map
        ? slotStates.get(String(slot.id))
        : slotStates?.[String(slot.id)];

      const el = document.createElement('div');
      el.className = 'app-spot app-spot--map' + (SLOT_SIZE > 32 ? ' app-spot--lg' : '');
      el.style.cssText = `left:${pxX(slot.x)}px;top:${pxY(slot.y)}px;width:${SLOT_SIZE}px;height:${SLOT_SIZE}px;`;
      if (editing) el.classList.add('is-editable');
      el.title = `Spot ${label}`;

      /**
       * A selected spot keeps its OWN label and shows its priority as a corner
       * badge. It used to do `el.textContent = String(priority)`, replacing
       * "Bike 27" with "1" — so the map showed "1, 2" while the caption
       * underneath read "Preferred spots: Bike 27, Bike 28" and there was no way
       * to tell which square was which bike. The ranking is secondary
       * information; which seat it is, is the primary information.
       */
      const guestTone = selectionTone === 'guest';
      const withPriorityBadge = (n) => {
        el.textContent = short;
        const badge = document.createElement('span');
        badge.textContent = String(n);
        badge.setAttribute('aria-hidden', 'true');
        badge.className = 'app-spot-badge';
        el.appendChild(badge);
        el.title = formatCopyText(COPY.spotMapEditor.preferredPriority, { label, priority: n });
      };

      if (reservationState === 'self') {
        el.classList.add('is-self');
        el.textContent = short;
        el.title = `${COPY.bookings.guestMapSelf}: ${label}`;
      } else if (reservationState === 'guest') {
        el.classList.add('is-guest');
        el.textContent = short;
        el.title = `${COPY.bookings.guestMapGuest}: ${label}`;
      } else if (isCurrent) {
        el.classList.add('is-current');
        el.textContent = short;
        el.title = formatCopyText(COPY.spotMapEditor.currentSeat, { label });
        if (priority > 0) {
          el.classList.add('is-current-preferred');
          withPriorityBadge(priority);
          el.title = formatCopyText(COPY.spotMapEditor.currentPreferredPriority, { label, priority });
        }
      } else if (priority > 0) {
        el.classList.add('is-selected');
        if (justPicked === slotId) el.classList.add('is-pop'); // 140 ms feedback on the tapped seat only, never on re-render
        if (guestTone) el.classList.add('is-guest-tone');
        withPriorityBadge(priority);
        if (hasAvailability && !isAvailable) {
          el.classList.add('is-conflict');
          el.title = formatCopyText(COPY.spotMapEditor.occupiedPreferredSeat, { label });
        }
      } else if (inRow) {
        el.classList.add('is-in-row');
        el.textContent = short;
      } else if (hasAvailability && isAvailable) {
        el.classList.add('is-available');
        el.textContent = short;
      } else if (hasAvailability && !isAvailable) {
        el.classList.add('is-occupied');
        el.textContent = short;
      } else {
        el.classList.add('is-neutral');
        el.textContent = short;
      }

      const canSelect = editing && !reservationState && (!hasAvailability || isAvailable || priority > 0);
      if (canSelect) {
        el.classList.add('is-editable');
        let pointerStart = null;
        el.addEventListener('pointerdown', (event) => { pointerStart = { x: event.clientX, y: event.clientY }; suppressSpotClick = false; });
        el.addEventListener('pointermove', (event) => {
          if (pointerStart && Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) > 8) suppressSpotClick = true;
        });
        el.addEventListener('click', () => {
          if (suppressSpotClick) { suppressSpotClick = false; return; }
          onSpotTap?.();
          const idx = selectedSlots.indexOf(slotId);
          if (idx !== -1) selectedSlots.splice(idx, 1);
          else {
            if (Number.isFinite(selectionLimit) && selectedSlots.length >= selectionLimit) selectedSlots.splice(0, selectedSlots.length);
            selectedSlots.push(slotId);
            justPicked = slotId;
          }
          render();
          justPicked = null;
        });
      } else if (reservationState || (hasAvailability && !isAvailable)) {
        el.classList.remove('is-editable');
      }

      floor.appendChild(el);
    });

    // Podium / stage objects (e.g. the instructor podium). Flat-coloured
    // markers — not seats, so they're non-interactive (no click, no pointer).
    // `obj.label` comes from NormalizedLayoutObject; providers that don't name
    // their fixtures fall back to the historic "P" / "Podium" pair.
    viewObjects.forEach(obj => {
      const objLabel = obj.label || COPY.spotMapEditor.podium;
      const el = document.createElement('div');
      el.className = 'app-spot-object';
      el.style.cssText = `left:${pxX(obj.x)}px;top:${pxY(obj.y)}px;width:${SLOT_SIZE + 14}px;height:${SLOT_SIZE}px;`;
      el.textContent = objLabel[0].toUpperCase();
      el.title = objLabel;
      floor.appendChild(el);
    });

    // Row +/- buttons (only while editing) — placed in the reserved right-hand lane.
    if (hasRowButtons) {
      const rowBtnX = floorW - EDGE_PAD - rowLaneW / 2;
      rowYs.forEach((y, idx) => {
        const isOn = selectedRows.has(y);
        const rowSlots = slotsByRow.get(y) || [];
        if (rowSlots.length === 0) return;
        const midY = (Math.min(...rowSlots.map(s => s.y)) + Math.max(...rowSlots.map(s => s.y))) / 2;

        const btn = document.createElement('button');
        btn.className = 'app-spot-rowbtn' + (isOn ? ' is-on' : '');
        btn.style.cssText = `left:${rowBtnX}px;top:${pxY(midY)}px;`;
        btn.textContent = isOn ? '−' : '+';
        btn.title = isOn
          ? formatCopyText(COPY.timetable.removeRow, { row: idx + 1 })
          : formatCopyText(COPY.timetable.addRow, { row: idx + 1 });
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (selectedRows.has(y)) selectedRows.delete(y);
          else selectedRows.add(y);
          render();
        });
        floor.appendChild(btn);
      });
    }

    // Crowded room (D12, 07 item 14): the clipped edge, fades, minimap and zoom buttons replace the
    // "Drag to pan" sentence. The spots keep their natural size; the map pans and pinch-zooms.
    if (floorW > scroll.clientWidth + 1 || floorH > scroll.clientHeight + 1) {
      if (zoom !== 1) floor.style.zoom = String(zoom);
      mountMapViewport({
        scroller: scroll, content: floor,
        onZoom: (z) => { zoom = z; },
        fitZoom: () => (scroll.clientWidth || floorW) / floorW,
      });
    } else {
      unmountMapViewport(scroll);
    }
    // Legend (open, taken, selected) when the map shows live availability; the guest map keeps its own key.
    if (Array.isArray(availableSlots) && !slotStates) container.insertAdjacentHTML('beforeend', spotLegendHtml());

    // Read-only unlock button, attached beneath the map.
    if (!editing) {
      const editBtn = document.createElement('button');
      editBtn.className = 'app-btn';
      editBtn.style.cssText = 'width:100%;margin-bottom:14px;background:color-mix(in srgb, var(--feat-autoupgrade) 12%, transparent);border:1px solid color-mix(in srgb, var(--feat-autoupgrade) 30%, transparent);color:var(--feat-autoupgrade);';
      editBtn.textContent = editLabel;
      editBtn.onclick = () => { editing = true; render(); };
      container.appendChild(editBtn);
    }

    // Hint text shown directly under the map when in edit mode
    if (editing && !hideEditHint) {
      const hint = document.createElement('div');
      hint.style.cssText = 'font-size:12px;color:var(--text-secondary);margin:2px 0 0;line-height:1.4;';
      hint.textContent = `${formatCopyText(COPY.spotMapEditor.editInstructionHtml, (spotNoun ? { spotNoun } : {}))}${rowGroups && rowYs.length > 1 ? ` ${formatCopyText(COPY.spotMapEditor.editRowsInstruction, (spotNoun ? { spotNoun } : {}))}` : ''}`;
      container.appendChild(hint);
    }

    // Optional extra controls (e.g. a per-entry toggle)
    if (extraControlsHtml) {
      const extra = document.createElement('div');
      extra.style.cssText = 'margin-bottom:12px;';
      extra.innerHTML = extraControlsHtml;
      container.appendChild(extra);
    }

    if (clearBelowMap) {
      const clearSel = document.createElement('button');
      clearSel.type = 'button';
      clearSel.className = 'app-btn app-spotmap-clear';
      clearSel.textContent = COPY.spotMapEditor.clearSelection;
      clearSel.disabled = selectedSlots.length === 0 && selectedRows.size === 0;
      clearSel.onclick = () => { selectedSlots.length = 0; selectedRows.clear(); render(); };
      container.appendChild(clearSel);
    }

    // Actions
    const actions = document.createElement('div');
    actions.className = 'app-spotmap-actions';
    actions.style.cssText = 'display:flex;gap:8px;';

    if (!hideClear) {
      const clearBtn = document.createElement('button');
      clearBtn.className = 'app-btn';
      clearBtn.style.cssText = 'flex:1;background:color-mix(in srgb, var(--text) 6%, transparent);border:1px solid color-mix(in srgb, var(--text) 12%, transparent);color:var(--text);';
      clearBtn.textContent = COPY.spotMapEditor.clearPreferences;
      clearBtn.onclick = () => { selectedSlots.length = 0; selectedRows.clear(); render(); };
      actions.appendChild(clearBtn);
    }

    const saveBtn = document.createElement('button');
    saveBtn.className = 'app-btn';
    saveBtn.style.cssText = `flex:${onDisable && !hideClear ? '1' : '2'};background:var(--feat-autoupgrade);color:#fff;`;
    saveBtn.textContent = mapChanged() ? `${COPY.spotMapEditor.saveMapAnd} ${saveLabel}` : saveLabel;
    saveBtn.onclick = () => onSave([...selectedSlots], [...selectedRows], container);

    actions.appendChild(saveBtn);

    if (onDisable) {
      const disableBtn = document.createElement('button');
      disableBtn.className = 'app-btn';
      disableBtn.style.cssText = 'flex:1;background:color-mix(in srgb, var(--danger) 10%, transparent);border:1px solid color-mix(in srgb, var(--danger) 20%, transparent);color:var(--danger);';
      disableBtn.textContent = disableLabel;
      disableBtn.onclick = () => onDisable(container);
      actions.appendChild(disableBtn);
    }

    if (!hideActions) container.appendChild(actions);
    if (typeof onSelectionChange === 'function') onSelectionChange([...selectedSlots], [...selectedRows]);
  };

  render();

  // Re-fit when the container width changes (orientation change, modal resize).
  // Only width matters — height changes from our own content are ignored to
  // avoid render loops.
  let lastWidth = container.clientWidth;
  let resizeRaf = 0;
  const ro = new ResizeObserver(() => {
    const w = container.clientWidth;
    if (w === lastWidth || w === 0) return;
    lastWidth = w;
    if (resizeRaf) cancelAnimationFrame(resizeRaf);
    resizeRaf = requestAnimationFrame(() => render());
  });
  ro.observe(container);
}
