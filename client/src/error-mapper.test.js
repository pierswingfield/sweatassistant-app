import { describe, it, expect } from 'vitest';
import { friendlyError, isSessionExpiredError, SESSION_EXPIRED_CODE } from './error-mapper.js';
import { COPY } from './copy.js';

describe('friendlyError (R13)', () => {
  it('maps the session-expired code to the session copy', () => {
    const err = Object.assign(new Error('anything'), { code: SESSION_EXPIRED_CODE });
    expect(friendlyError(err)).toBe(COPY.api.sessionExpired);
    expect(isSessionExpiredError(err)).toBe(true);
    expect(isSessionExpiredError(new Error(COPY.api.sessionExpired))).toBe(false);
  });

  it('turns transport failures into the connect sentence', () => {
    expect(friendlyError(new TypeError('Load failed'))).toBe(COPY.errors.connect);
    expect(friendlyError(new Error('Failed to fetch'))).toBe(COPY.errors.connect);
  });

  it('maps 429 and 5xx without showing the status', () => {
    expect(friendlyError({ status: 429, message: 'HTTP 429' })).toBe(COPY.errors.tooManyRequests);
    expect(friendlyError({ status: 502, message: 'HTTP 502' })).toBe(COPY.errors.gymNoResponse);
  });

  it('never lets technical text through', () => {
    for (const message of ['HTTP 500', 'getMemberships failed: 500', 'TypeError: x is not a function', 'IndexedDB not available', 'Error: {error}', '{"a":1}', 'Unexpected token < in JSON']) {
      expect(friendlyError(new Error(message)), message).toBe(COPY.errors.generic);
    }
  });

  it('keeps authored sentences and honours the caller fallback', () => {
    expect(friendlyError(new Error('Incorrect email or password.'))).toBe('Incorrect email or password.');
    expect(friendlyError(new Error(''), 'Couldn’t save.')).toBe('Couldn’t save.');
    expect(friendlyError(null)).toBe(COPY.errors.generic);
  });
});
