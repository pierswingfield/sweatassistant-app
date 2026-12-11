import { describe, it, expect, beforeEach, vi } from 'vitest';
import { openPage, closePage, pushLayer, isMobile, openPageCount, setDesktopBack, _resetForTests } from './modal-nav.js';

function mkModal(id) {
  const el = document.createElement('div');
  el.id = id; el.className = 'app-ovl'; el.style.display = 'none';
  el.innerHTML = '<div class="app-ovl-scrim"></div><div class="app-ovl-card"><div class="app-ovl-header"><h4>T</h4><button class="app-ovl-close">x</button></div><div class="app-ovl-body"></div></div>';
  document.body.appendChild(el);
  return el;
}
const setMobile = (m) => { window.matchMedia = (q) => ({ matches: m, media: q, addEventListener() {}, removeEventListener() {} }); };
const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));

beforeEach(() => { document.body.innerHTML = ''; document.body.removeAttribute('style'); _resetForTests(); history.replaceState(null, ''); window.scrollTo = vi.fn(); });

describe('modal-nav', () => {
  it('desktop: keeps the old display + .show contract, no history/lock', async () => {
    setMobile(false);
    const el = mkModal('a'); const len = history.length;
    openPage(el, { id: 'a' });
    await tick();
    expect(isMobile()).toBe(false);
    expect(el.style.display).toBe('flex');
    expect(el.classList.contains('show')).toBe(true);
    expect(el.classList.contains('app-page')).toBe(false);
    expect(history.length).toBe(len);
    expect(document.body.classList.contains('app-scroll-locked')).toBe(false);
  });

  it('mobile: pushes history, locks scroll, sets dialog semantics, back closes', async () => {
    setMobile(true);
    const el = mkModal('b'); const onClose = vi.fn();
    openPage(el, { id: 'b', onClose });
    await tick();
    expect(el.classList.contains('app-page')).toBe(true);
    expect(el.getAttribute('role')).toBe('dialog');
    expect(el.getAttribute('aria-modal')).toBe('true');
    expect(history.state.appNavId).toBe('b');
    expect(document.body.classList.contains('app-scroll-locked')).toBe(true);
    expect(openPageCount()).toBe(1);
    history.back();
    await tick(50);
    expect(openPageCount()).toBe(0);
    expect(onClose).toHaveBeenCalled();
    expect(document.body.classList.contains('app-scroll-locked')).toBe(false);
  });

  it('mobile: locks and restores the isolated app-body scroll position', async () => {
    setMobile(true);
    const scroller = document.createElement('main');
    scroller.className = 'app-body';
    scroller.scrollTop = 87;
    document.body.appendChild(scroller);
    const el = mkModal('scroll-lock');

    openPage(el, { id: 'scroll-lock' });
    await tick();
    expect(scroller.classList.contains('app-scroll-locked')).toBe(true);
    expect(scroller.scrollTop).toBe(87);

    history.back();
    await tick(50);
    expect(scroller.classList.contains('app-scroll-locked')).toBe(false);
    expect(scroller.scrollTop).toBe(87);
  });

  it('mobile timetable: locks and restores the inner class-content scroller', async () => {
    setMobile(true);
    const scroller = document.createElement('main');
    scroller.className = 'app-body app-timetable-active';
    const grid = document.createElement('div');
    grid.className = 'app-timetable-list';
    grid.scrollTop = 231;
    scroller.appendChild(grid);
    document.body.appendChild(scroller);
    const el = mkModal('timetable-scroll-lock');

    openPage(el, { id: 'timetable-scroll-lock' });
    await tick();
    expect(scroller.classList.contains('app-scroll-locked')).toBe(false);
    expect(grid.classList.contains('app-scroll-locked')).toBe(true);
    expect(grid.scrollTop).toBe(231);

    history.back();
    await tick(50);
    expect(grid.classList.contains('app-scroll-locked')).toBe(false);
    expect(grid.scrollTop).toBe(231);
  });

  it('mobile: X goes through history.back and the dirty guard can veto', async () => {
    setMobile(true);
    const el = mkModal('c'); let dirty = true;
    openPage(el, { id: 'c', canClose: () => !dirty });
    await tick();
    el.querySelector('.app-ovl-close').click();
    await tick(50);
    expect(openPageCount()).toBe(1);
    dirty = false;
    el.querySelector('.app-ovl-close').click();
    await tick(50);
    expect(openPageCount()).toBe(0);
  });

  it('mobile: Escape closes the topmost page; scroll lock is counted across nesting', async () => {
    setMobile(true);
    const a = mkModal('d'); const b = mkModal('e');
    openPage(a, { id: 'd' }); openPage(b, { id: 'e' });
    await tick();
    expect(openPageCount()).toBe(2);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await tick(50);
    expect(openPageCount()).toBe(1);
    expect(document.body.classList.contains('app-scroll-locked')).toBe(true);
    history.back();
    await tick(50);
    expect(openPageCount()).toBe(0);
    expect(document.body.classList.contains('app-scroll-locked')).toBe(false);
  });

  it('closePage on an unregistered element is a no-op', () => {
    expect(() => closePage(document.createElement('div'))).not.toThrow();
  });

  it('layers: back dismisses the layer only; release pops its entry; desktop is a no-op', async () => {
    setMobile(true);
    const el = mkModal('f'); openPage(el, { id: 'f' });
    const onBack = vi.fn();
    const layer = pushLayer({ id: 'dlg', onBack });
    await tick();
    expect(openPageCount()).toBe(2);
    history.back();
    await tick(50);
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(openPageCount()).toBe(1);          // the page beneath stays
    const again = pushLayer({ id: 'dlg2', onBack });
    again.release();                           // programmatic dismissal
    await tick(50);
    expect(openPageCount()).toBe(1);
    layer.release();                           // already gone: harmless
    setMobile(false);
    expect(() => pushLayer({}).release()).not.toThrow();
  });

  it('a canClose that vetoes keeps the page open and re-pushes its entry (in-flight checkout)', async () => {
    setMobile(true);
    const el = mkModal('g');
    let busy = true;
    openPage(el, { id: 'g', canClose: () => !busy });
    await tick();
    history.back();
    await tick(60);
    expect(openPageCount()).toBe(1);
    expect(history.state.appNavId).toBe('g');
    busy = false;
    history.back();
    await tick(60);
    expect(openPageCount()).toBe(0);
  });

  it('replaceEl: the new page takes over the old page\'s history slot (no extra entry, Back leaves the flow)', async () => {
    setMobile(true);
    const a = mkModal('h'); const b = mkModal('i');
    const onCloseA = vi.fn();
    openPage(a, { id: 'h', onClose: onCloseA });
    await tick();
    const depthBefore = history.state.appNavDepth;
    openPage(b, { id: 'i', replaceEl: a });
    await tick();
    expect(openPageCount()).toBe(1);
    expect(history.state.appNavId).toBe('i');
    expect(history.state.appNavDepth).toBe(depthBefore);
    expect(onCloseA).toHaveBeenCalledTimes(1);
    expect(document.documentElement.classList.contains('app-scroll-locked')).toBe(true);
    history.back();
    await tick(60);
    expect(openPageCount()).toBe(0);
    expect(document.documentElement.classList.contains('app-scroll-locked')).toBe(false);
  });

  it('a layer that captures the header gets the X/Back click, guarded by its canClose', async () => {
    setMobile(true);
    const el = mkModal('j');
    openPage(el, { id: 'j' });
    let dirty = true;
    const onBack = vi.fn();
    pushLayer({ id: 'j-sub', captureHeader: true, canClose: () => !dirty, onBack });
    await tick();
    el.querySelector('.app-ovl-close').click();
    await tick(60);
    expect(onBack).not.toHaveBeenCalled();     // vetoed
    expect(openPageCount()).toBe(2);
    dirty = false;
    el.querySelector('.app-ovl-close').click();
    await tick(60);
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(openPageCount()).toBe(1);           // the page itself stays
  });
});

describe('modal-nav desktop flow steps (desktop mirrors mobile)', () => {
  it('a desktop layer that opts in runs onBack on release; others stay no-ops', async () => {
    setMobile(false);
    const onBack = vi.fn();
    pushLayer({ id: 'plain', onBack }).release();
    await tick(30);
    expect(onBack).not.toHaveBeenCalled();
    const onBack2 = vi.fn();
    pushLayer({ id: 'flow', desktop: true, onBack: onBack2 }).release();
    expect(onBack2).not.toHaveBeenCalled(); // deferred, so the caller may open a new page from onBack
    await tick(30);
    expect(onBack2).toHaveBeenCalledTimes(1);
  });

  it('desktop: the visible back arrow steps back, the x never does', async () => {
    setMobile(false);
    const el = mkModal('d'); openPage(el, { id: 'd' }); await tick();
    const onBack = vi.fn();
    pushLayer({ id: 'flow', desktop: true, captureHeader: true, onBack });
    setDesktopBack(el, true);
    const arrow = el.querySelector('.app-flow-back');
    expect(arrow.hidden).toBe(false);
    el.querySelector('.app-ovl-close').click();
    await tick(30);
    expect(onBack).not.toHaveBeenCalled();
    arrow.click();
    await tick(30);
    expect(onBack).toHaveBeenCalledTimes(1);
    setDesktopBack(el, false);
    expect(arrow.hidden).toBe(true);
  });

  it('mobile never gets the extra arrow', () => {
    setMobile(true);
    const el = mkModal('m');
    setDesktopBack(el, true);
    expect(el.querySelector('.app-flow-back')).toBeNull();
  });

  it('replaceEl hides the replaced page on desktop', async () => {
    setMobile(false);
    const a = mkModal('ra'); const b = mkModal('rb');
    openPage(a, { id: 'ra', remove: true }); await tick();
    openPage(b, { id: 'rb', replaceEl: a }); await tick(350);
    expect(document.getElementById('ra')).toBeNull();
    expect(b.classList.contains('show')).toBe(true);
  });

  describe('--vvh (iOS keyboard height)', () => {
    const fakeVV = (height) => {
      const vv = new EventTarget(); vv.height = height; vv.offsetTop = 0;
      Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true });
      return vv;
    };
    it('applies only while an editable field in the page has focus', async () => {
      setMobile(true);
      const vv = fakeVV(587);
      const el = mkModal('vv'); el.querySelector('.app-ovl-body').innerHTML = '<input id="vi" type="text"><button id="vb">b</button>';
      openPage(el, { id: 'vv' });
      await tick();
      // stale shrunk visualViewport, nothing focused: fall back to 100dvh
      vv.dispatchEvent(new Event('resize'));
      expect(el.style.getPropertyValue('--vvh')).toBe('');
      // button focus is not a keyboard
      el.querySelector('#vb').focus();
      vv.dispatchEvent(new Event('resize'));
      expect(el.style.getPropertyValue('--vvh')).toBe('');
      // focused input: page follows the visual viewport
      el.querySelector('#vi').focus();
      await tick();
      expect(el.style.getPropertyValue('--vvh')).toBe('587px');
      // focus leaves: removed
      el.querySelector('#vi').blur();
      await tick();
      expect(el.style.getPropertyValue('--vvh')).toBe('');
      expect(el.style.getPropertyValue('--vvt')).toBe('');
      delete window.visualViewport;
    });
  });
});
