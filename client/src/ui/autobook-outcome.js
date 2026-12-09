// Toasts for a finished (or refused) Auto-Book queue request. Pure so the outcomes are testable.
import { COPY, formatCopyText } from '../copy.js';
import { autoBookCreditWarning } from './booking-copy.js';
import { friendlyError } from '../error-mapper.js';

/** Success first, then every server warning, the credit shortfall and any guest-eligibility note. */
export function autoBookOutcomeToasts({ className, warnings = [], shortfall = 0, guestWarning = null } = {}) {
  const toasts = [{ type: 'success', text: formatCopyText(COPY.timetable.autoBookScheduled, { className }) }];
  for (const w of warnings || []) {
    const text = typeof w === 'string' ? w : w && w.message;
    if (text) toasts.push({ type: 'warning', text });
  }
  const credit = autoBookCreditWarning(shortfall);
  if (credit) toasts.push({ type: 'warning', text: credit });
  if (guestWarning) toasts.push({ type: 'warning', text: String(guestWarning) });
  return toasts;
}

/** A refusal (409 DUPLICATE_AUTO_BOOK, quota, ...) is always an error toast. */
export function autoBookFailureToast(err) {
  // Authored refusals (duplicate, quota) keep their own sentence; anything technical falls back to the copy.
  return { type: 'error', text: friendlyError(err, COPY.timetable.autoBookScheduleFailed) };
}

/**
 * Queue one Auto-Book and report it (R5j). The triggering button's runButton spinner is the
 * only "working" signal: nothing is announced while the request is in flight, then exactly one
 * success notification (plus any warnings) or one error. A refused overlap is shown through
 * `confirmOverlap`; backing out announces nothing.
 *
 *   submit(body)            -> api.addAutoBooking; throws on a refusal
 *   confirmOverlap(warnings) -> Promise<boolean>
 *   notify(text, type)      -> showToast
 * Resolves { status: 'ok' | 'cancelled' | 'failed', queued?, error? }.
 */
export async function queueAutoBook({ body, submit, confirmOverlap, notify, className, shortfall = 0 }) {
  try {
    let queued;
    try {
      queued = await submit(body);
    } catch (err) {
      if (err?.code !== 'OVERLAP_CONFIRM_REQUIRED') throw err;
      if (!(await confirmOverlap(err.warnings))) return { status: 'cancelled' };
      queued = await submit({ ...body, confirmOverlap: true });
    }
    autoBookOutcomeToasts({
      className, warnings: queued?.warnings, shortfall, guestWarning: queued?.guestEligibilityWarning,
    }).forEach((t) => notify(t.text, t.type));
    return { status: 'ok', queued };
  } catch (err) {
    const failure = autoBookFailureToast(err);
    notify(failure.text, failure.type);
    return { status: 'failed', error: err };
  }
}
