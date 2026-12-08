import { describe, it, expect } from 'vitest';
import { chooseSpotSize, columnCount, hitPad, viewportEdges, viewportFrame, clampZoom, SPOT_PX, SPOT_PITCH_PX, SPOT_LG_PX } from './map-viewport.js';

describe('map viewport (S15, D12)', () => {
  it('32px at a 44px pitch by default; 48px only for a few-column room that fits', () => {
    expect(chooseSpotSize({ cols: 8, availW: 358, widthUnits: 7, minNeighbourUnits: 1 })).toEqual({ spotPx: SPOT_PX, pitchPx: SPOT_PITCH_PX });
    expect(chooseSpotSize({ cols: 4, availW: 358, widthUnits: 3, minNeighbourUnits: 1 }).spotPx).toBe(SPOT_LG_PX);
    expect(chooseSpotSize({ cols: 5, availW: 300, widthUnits: 4, minNeighbourUnits: 1 }).spotPx).toBe(SPOT_PX); // 4*72+48 > 300
    expect(chooseSpotSize({ cols: 3, rotated: true, availW: 358, widthUnits: 2, minNeighbourUnits: 1 }).spotPx).toBe(SPOT_PX);
  });

  it('hit pad tiles 44px boxes without overlap', () => {
    expect(hitPad(32, 44)).toBe(6);
    expect(hitPad(48, 72)).toBe(0);
    expect(hitPad(32, 35)).toBe(1.5);
  });

  it('counts columns, edges, frame and zoom bounds', () => {
    expect(columnCount([{ x: 0 }, { x: 0.1 }, { x: 1 }, { x: 2 }])).toBe(3);
    expect(viewportEdges({ scrollLeft: 0, scrollTop: 0, clientWidth: 358, clientHeight: 200, scrollWidth: 386, scrollHeight: 200 }))
      .toEqual({ left: false, right: true, top: false, bottom: false });
    expect(viewportFrame({ scrollLeft: 50, scrollTop: 0, clientWidth: 100, clientHeight: 50, scrollWidth: 200, scrollHeight: 50 }))
      .toEqual({ x: 0.25, y: 0, w: 0.5, h: 1 });
    expect(clampZoom(5, 0.8)).toBe(2);
    expect(clampZoom(0.1, 0.8)).toBe(0.8);
  });
});
