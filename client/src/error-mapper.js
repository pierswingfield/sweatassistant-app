// Client error mapper (R13). Every error that reaches a toast or an inline message
// goes through friendlyError(): a raw `message`, HTTP status or `{error}` never
// reaches the screen. Authored server messages (written for members) pass through;
// anything that looks technical is replaced by the shared copy in COPY.errors.
import { COPY } from './copy.js';

export const SESSION_EXPIRED_CODE = 'SESSION_EXPIRED';

// Stable machine codes -> copy. Unknown codes fall through to message handling.
const CODE_COPY = {
  [SESSION_EXPIRED_CODE]: () => COPY.api.sessionExpired,
  RATE_LIMITED: () => COPY.errors.tooManyRequests,
};

// Text that is a symptom, not a sentence: status codes, exception names, transport
// jargon, template placeholders, JSON, "failed:" suffixes.
const TECHNICAL = /^\s*(HTTP\s*\d|Error\b|TypeError|RangeError|SyntaxError|undefined|null|\[object)|\b(HTTP\s*\d{3}|status\s*\d{3}|ECONN\w*|ENOTFOUND|ETIMEDOUT|Failed to fetch|Load failed|NetworkError|IndexedDB|Unexpected token|is not (a function|defined)|Cannot read)\b|\bfailed:|\$\{|\{\w+\}|^\s*[{[]/i;

const isNetworkError = (err) => err instanceof TypeError
  || /^(Failed to fetch|Load failed|NetworkError)/i.test(String(err?.message || ''));

/**
 * Map any thrown value to a sentence safe to show. `fallback` is used when nothing
 * more specific is known (default COPY.errors.generic).
 */
export function friendlyError(err, fallback = COPY.errors.generic) {
  if (err == null) return fallback;
  if (typeof err === 'string') err = { message: err };

  const byCode = err.code && CODE_COPY[err.code];
  if (byCode) return byCode();

  if (isNetworkError(err)) return COPY.errors.connect;

  const status = Number(err.status);
  if (status === 429) return COPY.errors.tooManyRequests;

  const message = typeof err.message === 'string' ? err.message.trim() : '';
  if (message && !TECHNICAL.test(message)) return message;

  if (status >= 500) return COPY.errors.gymNoResponse;
  return fallback;
}

/** True when the error means the Dibs session is gone (api.js already logged out). */
export function isSessionExpiredError(err) {
  return !!err && err.code === SESSION_EXPIRED_CODE;
}
