import { describe, expect, it } from 'vitest';
import { autoBookTapAction, findScheduledEntry } from './autobook-tap.js';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { autoBookOutcomeToasts, autoBookFailureToast, queueAutoBook } from './autobook-outcome.js';

describe('one-tap Auto-Book decision', () => {
  it('queues in one tap with a saved map or when the studio has no seat map', () => {
    expect(autoBookTapAction({ hasMap: true, hasPrefs: true })).toBe('queue-now');
    expect(autoBookTapAction({ hasMap: false, hasPrefs: false })).toBe('queue-now');
  });
  it('opens the setup flow when there is a map but no saved preferences', () => {
    expect(autoBookTapAction({ hasMap: true, hasPrefs: false })).toBe('open-setup');
  });
});

describe('Auto-Book outcome toasts', () => {
  it('success alone', () => {
    expect(autoBookOutcomeToasts({ className: 'Ride 45' }).map((t) => t.type)).toEqual(['success']);
  });
  it('adds server warnings, the credit shortfall and the guest note after success', () => {
    const toasts = autoBookOutcomeToasts({
      className: 'Ride 45', warnings: [{ message: 'Overlaps your 07:30 class' }, { message: 'Already booked' }], shortfall: 1, guestWarning: 'Guest rechecked later',
    });
    expect(toasts[0].type).toBe('success');
    expect(toasts.slice(1).map((t) => t.text)).toEqual([
      'Overlaps your 07:30 class', 'Already booked', '1 more credit is required for Auto-Book to work.', 'Guest rechecked later',
    ]);
    expect(toasts.slice(1).every((t) => t.type === 'warning')).toBe(true);
  });
  it('pluralises the credit warning', () => {
    expect(autoBookOutcomeToasts({ className: 'x', shortfall: 3 })[1].text).toBe('3 more credits are required for Auto-Book to work.');
  });
  it('a duplicate refusal is an error toast', () => {
    const t = autoBookFailureToast(Object.assign(new Error('This class is already in your Auto-Book queue.'), { code: 'DUPLICATE_AUTO_BOOK', status: 409 }));
    expect(t.type).toBe('error');
    expect(t.text).toContain('already in your Auto-Book queue');
  });
});

describe('tapping Scheduled opens the entry, never deletes it', () => {
  const list = [{ id: 1, event_id: 100, gym_id: 'a' }, { id: 2, event_id: 100, gym_id: 'b' }, { id: 3, event_id: 200, gym_id: 'a' }];
  it('finds the queued entry for the event and gym (wrapped or bare list)', () => {
    expect(findScheduledEntry(list, { id: '100', gymId: 'b' }).id).toBe(2);
    expect(findScheduledEntry({ data: list }, { id: 200, gymId: 'a' }).id).toBe(3);
  });
  it('returns null when nothing is queued', () => {
    expect(findScheduledEntry(list, { id: 999, gymId: 'a' })).toBeNull();
    expect(findScheduledEntry(undefined, { id: 1 })).toBeNull();
  });
  it('does not mark a class from another gym scheduled when the provider IDs match', () => {
    expect(findScheduledEntry([list[0]], { id: '100', gymId: 'b' })).toBeNull();
  });
});

// R5j: scheduling an Auto-Book announced twice ("Scheduling auto-booking..." then
// "Auto-Book scheduled for ..."). The button spinner is the working state; one notice on success.
describe('queueAutoBook notifies once (R5j)', () => {
  const deferred = () => { let resolve; let reject; const promise = new Promise((r, j) => { resolve = r; reject = j; }); return { promise, resolve, reject }; };

  it('says nothing while the request is in flight, then exactly one success', async () => {
    const notes = []; const d = deferred();
    const p = queueAutoBook({ body: {}, submit: () => d.promise, confirmOverlap: async () => true, notify: (text, type) => notes.push({ text, type }), className: 'Ride 45' });
    await Promise.resolve();
    expect(notes).toEqual([]);
    d.resolve({ success: true, warnings: [] });
    expect((await p).status).toBe('ok');
    expect(notes).toEqual([{ type: 'success', text: 'Auto-Book scheduled for Ride 45.' }]);
  });

  it('a refusal is one error and no success', async () => {
    const notes = [];
    const r = await queueAutoBook({
      body: {}, notify: (text, type) => notes.push({ text, type }), className: 'x', confirmOverlap: async () => true,
      submit: async () => { throw Object.assign(new Error('Auto-Book queue is full (10 queued). Remove one before adding another.'), { status: 429 }); },
    });
    expect(r.status).toBe('failed');
    expect(notes.map((n) => n.type)).toEqual(['error']);
  });

  it('an overlap is confirmed before one success; backing out announces nothing', async () => {
    const overlap = Object.assign(new Error('clash'), { code: 'OVERLAP_CONFIRM_REQUIRED', warnings: [{ message: 'Overlaps your 07:30 class' }] });
    const bodies = []; const notes = [];
    const submit = async (b) => { bodies.push(b); if (!b.confirmOverlap) throw overlap; return { warnings: overlap.warnings }; };
    const ok = await queueAutoBook({ body: { eventId: 1 }, submit, confirmOverlap: async () => true, notify: (t, type) => notes.push(type), className: 'x' });
    expect(ok.status).toBe('ok');
    expect(bodies.map((b) => !!b.confirmOverlap)).toEqual([false, true]);
    expect(notes).toEqual(['success', 'warning']);
    const quiet = [];
    const back = await queueAutoBook({ body: {}, submit, confirmOverlap: async () => false, notify: (t) => quiet.push(t), className: 'x' });
    expect(back.status).toBe('cancelled');
    expect(quiet).toEqual([]);
  });

  it('the timetable schedules through queueAutoBook with no in-flight toast', () => {
    const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'timetable.js'), 'utf8');
    const start = src.indexOf('async function saveAutoBookPreferences(');
    const body = src.slice(start, src.indexOf('\n}\n', start));
    expect(body).toContain('queueAutoBook(');
    // Before the queue call: no toast of any kind (the button spinner is the working state).
    expect(body.slice(0, body.indexOf('queueAutoBook(')).match(/showToast\(/g)).toBeNull();
  });
});
