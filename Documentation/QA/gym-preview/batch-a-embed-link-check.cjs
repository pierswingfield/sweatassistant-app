'use strict';

// One isolated Web Integrations link, with an in-memory database and no background jobs.
// The --check* modes replay success and failures through the real adapter, offline.
// Only the member enters credentials for the scoped live checks.
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { createInterface } = require('node:readline/promises');
const { Writable } = require('node:stream');
const { setTimeout: delay } = require('node:timers/promises');

const targets = new Map([
  ['1rebel-uk', { label: '1Rebel', tenant: '1rebel', londonClassId: '645033' }],
  ['karve-london', { label: 'KARVE', tenant: 'karveclub', londonClassId: '13372' }],
]);
const gymId = process.argv[3] ?? '1rebel-uk';
const target = targets.get(gymId);
const origin = target ? 'https://' + target.tenant + '.marianatek.com' : '';
const callback = target ? 'https://' + target.tenant + '.marianaiframes.com/iframe/callback/' : '';
const clientId = 'sbLziNCoF5HcOhkSV6zRL8O7betwd3mDDIQbWZa3';
const scope = 'read:account';
const mode = process.argv[2] ?? '--check';
const live = ['--live', '--live-renewal', '--live-account-reads'].includes(mode);
const verifyAccountReads = ['--live-account-reads', '--check-account-reads'].includes(mode);
const paymentOptionsPath = '/api/customer/v1/classes/' + target?.londonClassId + '/payment_options';
const reservationsPath = '/api/customer/v1/me/reservations';
const sinceDate = new Date(Date.now() - 90 * 86400_000).toISOString().slice(0, 10);
const renewalModes = new Set(['--live-renewal', '--check-renewal', '--check-renewal-401', '--check-login-200']);
const verifyRenewal = renewalModes.has(mode);
const replayRefusal = mode === '--check-401';
const replayRedirectRefusal = mode === '--check-redirect';
const replayRenewalRefusal = mode === '--check-renewal-401';
const replayLoginPage = mode === '--check-login-200';
const allowed = new Set([
  'GET /o/authorize', 'GET /o/authorize/', 'GET /auth/login/', 'POST /auth/login/',
  'POST /o/token/', 'GET /api/customer/v1/me/account',
]);
if (verifyRenewal) {
  allowed.add('GET /api/customer/v1/me/credits');
  allowed.add('GET /api/customer/v1/me/memberships');
}
const maxRequests = verifyAccountReads ? 15 : verifyRenewal ? 12 : 8;
const transport = global.fetch;
if (!live) require('./loopback-only-preload.cjs');
const oauthErrors = new Set([
  'invalid_request', 'invalid_client', 'invalid_grant', 'unauthorized_client',
  'unsupported_grant_type', 'invalid_scope', 'server_error', 'temporarily_unavailable',
]);
const stages = new Map([
  ['GET /o/authorize', 'authorization'],
  ['GET /o/authorize/', 'authorization'],
  ['GET /auth/login/', 'login form'],
  ['POST /auth/login/', 'credential submission'],
  ['POST /o/token/', 'token exchange'],
  ['GET /api/customer/v1/me/account', 'profile read'],
  ['GET /api/customer/v1/me/credits', 'credits read'],
  ['GET /api/customer/v1/me/memberships', 'memberships read'],
]);
if (verifyAccountReads) {
  for (const [path, label] of [[paymentOptionsPath, 'class eligibility'], [reservationsPath, 'reservation reads']]) {
    allowed.add('GET ' + path);
    stages.set('GET ' + path, label);
  }
}
// Show generic English route identifiers only. Mask unknown segments and
// never disclose query values, even when they look harmless.
const genericAuthWords = new Set((
  'account activate activation agreement auth captcha challenge change check choose complete confirm ' +
  'consent continue country create credentials customer decline device email enroll enrollments expired ' +
  'factor first force forgot identity language location login logout mandatory method mfa missing ' +
  'onboard onboarding opt otp password pending phone policy privacy profile recovery region register ' +
  'renew reset required resend select session set signup sms sso step terms tos totp two update ' +
  'user validate verification verify waiver welcome'
).split(' '));
let db;
let count = 0;
let stopped = false;
let stage = 'setup';
let responseStatus;
let tokenRefusal;
let redirectRefusal;
let loginPageSignal;
let renewing = false;
let refreshAttempted = false;
let refreshed = false;
let readingAccount = false;

function isAllowed(url, method) {
  if (url.origin !== origin || url.username || url.password || url.hash || !allowed.has(method + ' ' + url.pathname)) return false;
  if (url.pathname === paymentOptionsPath) return readingAccount && !url.search;
  if (url.pathname !== reservationsPath) return true;
  const p = url.searchParams;
  const upcoming = p.get('is_upcoming');
  return readingAccount && ['true', 'false'].includes(upcoming)
    && (upcoming === 'true' ? !p.has('min_start_date') : p.get('min_start_date') === sinceDate)
    && [...p.keys()].every(key => ['is_upcoming', 'min_start_date', 'page_size', 'page'].includes(key) && p.getAll(key).length === 1)
    && (!p.has('page_size') || p.get('page_size') === '100')
    && (!p.has('page') || /^[1-4]$/.test(p.get('page')));
}

async function credentials() {
  if (!live) return ['synthetic@example.invalid', 'synthetic-password'];
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('TTY required');
  const discard = new Writable({ write(_chunk, _encoding, done) { done(); } });
  const io = createInterface({ input: process.stdin, output: discard, terminal: true, historySize: 0 });
  const controller = new AbortController();
  io.once('SIGINT', () => controller.abort());
  async function ask(label) {
    process.stdout.write(label + ' (hidden): ');
    try { return await io.question('', { signal: controller.signal }); }
    finally { process.stdout.write('\n'); }
  }
  try { return [await ask(target.label + ' email'), await ask(target.label + ' password')]; }
  finally { io.close(); }
}

function replay(url, method, options) {
  const params = url.searchParams;
  const redirect = (dest) => new Response(null, { status: 302, headers: { Location: dest } });
  if (url.pathname.startsWith('/o/authorize')) {
    assert.equal(params.get('client_id'), clientId);
    assert.equal(params.get('redirect_uri'), callback);
    assert.equal(params.get('scope'), scope);
    assert.equal(params.get('code_challenge_method'), 'S256');
    assert.match(params.get('code_challenge'), /^[A-Za-z0-9_-]{43}$/);
    if (count > 1) return redirect(callback + '?code=synthetic-code');
    return redirect(origin + '/auth/login/?next=' + encodeURIComponent(url.pathname + url.search));
  }
  if (url.pathname === '/auth/login/' && method === 'GET') {
    return new Response('<input name="csrfmiddlewaretoken" value="synthetic-csrf"><input type="password" name="password">', {
      headers: { 'content-type': 'text/html' },
    });
  }
  if (url.pathname === '/auth/login/') {
    const form = new URLSearchParams(options.body);
    assert.equal(form.get('username'), 'synthetic@example.invalid');
    assert.equal(form.get('password'), 'synthetic-password');
    assert.equal(form.get('csrfmiddlewaretoken'), 'synthetic-csrf');
    if (replayLoginPage) {
      const html = '<title>Log In</title><script>const phrase = "Too many login attempts";</script>' +
        '<p>Incorrect email or password.</p><span>private-body-marker</span>' +
        '<input name="csrfmiddlewaretoken" value="private-csrf-marker"><input type="password" name="password">';
      return new Response(html, { headers: { 'content-type': 'text/html' } });
    }
    if (replayRedirectRefusal) {
      const base = gymId === 'karve-london' ? origin : 'https://private-host-marker.invalid';
      return redirect(base + '/auth/verify_email/private-path-marker/?error=private-value-marker&next=/private-next-marker');
    }
    return redirect(origin + form.get('next'));
  }
  if (url.pathname === '/o/token/') {
    const form = new URLSearchParams(options.body);
    if (form.get('grant_type') === 'refresh_token') {
      assert.equal(form.get('refresh_token'), 'synthetic-refresh');
      assert.equal(form.get('client_id'), clientId);
      if (replayRenewalRefusal) {
        return Response.json({ error: 'invalid_grant', error_description: 'private-refresh-marker' }, { status: 401 });
      }
      return Response.json({ access_token: 'synthetic-renewed-access' });
    }
    assert.equal(form.get('grant_type'), 'authorization_code');
    assert.equal(form.get('redirect_uri'), callback);
    assert.equal(form.get('code'), 'synthetic-code');
    assert.match(form.get('code_verifier'), /^[A-Za-z0-9_-]{43}$/);
    if (replayRefusal) {
      return Response.json(
        { error: 'invalid_client', error_description: 'private-body-marker', access_token: 'private-token-marker' },
        { status: 401, headers: { 'www-authenticate': 'Basic realm="private-header-marker"' } },
      );
    }
    return Response.json({ access_token: 'synthetic-access', refresh_token: 'synthetic-refresh' });
  }
  const access = refreshed ? 'synthetic-renewed-access' : 'synthetic-access';
  assert.equal(new Headers(options.headers).get('authorization'), 'Bearer ' + access);
  if (url.pathname.endsWith('/credits')) return Response.json({ results: [{ count: 0 }] });
  if (url.pathname.endsWith('/memberships')) return Response.json({ results: [] });
  if (url.pathname === paymentOptionsPath) return Response.json({
    user_payment_options: [{ id: 'fixture-option', error_code: gymId === 'karve-london' ? null : 'fixture-ineligible' }],
    guest_payment_options: [],
  });
  if (url.pathname === reservationsPath) return Response.json({ results: [] });
  return Response.json({ id: 42, email: 'synthetic@example.invalid', first_name: 'Fixture' });
}

async function describeTokenRefusal(res) {
  const type = res.headers.get('content-type') || '';
  const data = /^application\/(?:[^;\s]+\+)?json(?:\s*;|$)/i.test(type)
    ? await res.clone().json().catch(() => null)
    : null;
  const label = oauthErrors.has(data?.error) ? data.error : 'unrecognized or absent';
  const header = res.headers.get('www-authenticate');
  const scheme = header?.match(/^[\t ]*(Basic|Bearer)(?:\s|$)/i)?.[1]?.toLowerCase();
  const challenge = scheme || (header === null ? 'absent' : 'other');
  return 'OAuth error: ' + label + '; authentication challenge: ' + challenge;
}

function hasSignInControls(html) {
  return /name=["']csrfmiddlewaretoken["']/i.test(html) && /type=["']password["']/i.test(html);
}

async function describeLoginPage(res) {
  if (!(res.headers.get('content-type') || '').toLowerCase().includes('text/html')) {
    return 'sign-in response: not recognized as HTML';
  }
  const html = await res.clone().text().catch(() => '');
  // Collect only fixed signals. Discard script, style and template contents that
  // can include every possible message regardless of the returned form state.
  const text = html.replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|template|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;/gi, ' ').replace(/\s+/g, ' ');
  const signals = [];
  if (hasSignInControls(html)) signals.push('sign-in form');
  if (/\b(?:invalid credentials|(?:incorrect|invalid) (?:email(?: address)? or password|username or password)|(?:email(?: address)?|username) (?:and|or) password (?:was |were |is |are )?incorrect)\b/i.test(text)) {
    signals.push('credential-rejection phrase');
  }
  if (/\b(?:verify (?:that )?you (?:are|re) human|complete the (?:captcha|security check)|two-factor authentication|enter (?:your|the) verification code)\b/i.test(text)) {
    signals.push('verification or challenge phrase');
  }
  if (/\b(?:too many (?:requests|login attempts|failed attempts)|(?:account|login) (?:is )?temporarily locked)\b/i.test(text)) {
    signals.push('rate-limit or lock phrase');
  }
  return 'sign-in response: HTML; signals: ' + (signals.join(', ') || 'none recognized');
}

function describeRedirect(next) {
  const sameTenant = next.origin === origin;
  const callbackHost = next.origin === new URL(callback).origin;
  const host = sameTenant ? 'same tenant' : (callbackHost ? 'registered callback host' : 'other origin');
  const knownPath = [...stages.keys()].some((key) => key.split(' ')[1] === next.pathname);
  const path = next.origin + next.pathname === callback ? 'registered callback'
    : (knownPath ? 'known path' : (next.pathname.startsWith('/auth/') ? 'other auth path' : 'other path'));
  const params = ['code', 'error', 'next'].filter((name) => next.searchParams.has(name));
  const shape = sameTenant && path === 'other auth path'
    ? next.pathname.split('/').filter(Boolean).slice(0, 5).map((segment) =>
      segment.length <= 48 && /^[a-z]+(?:[-_][a-z]+)*$/.test(segment) &&
        segment.split(/[-_]/).every((word) => genericAuthWords.has(word)) ? segment : '[redacted]',
    ).join('/')
    : '';
  return 'redirect host: ' + host + '; path: ' + path + (shape ? ' (/' + shape + ')' : '')
    + '; parameter names: ' + (params.join(', ') || 'none');
}

async function restrictedFetch(input, options = {}) {
  const url = new URL(input);
  const method = options.method || 'GET';
  if (stopped || count >= (renewing || readingAccount ? maxRequests : 8) || !isAllowed(url, method)) throw new Error('Request denied');
  if (readingAccount && url.pathname !== paymentOptionsPath && url.pathname !== reservationsPath) throw new Error('Unexpected account verification request');
  stage = stages.get(method + ' ' + url.pathname);
  if (url.pathname === reservationsPath) stage = url.searchParams.get('is_upcoming') === 'true' ? 'upcoming reservations' : 'class history';
  if (url.pathname === '/o/token/') {
    const grant = new URLSearchParams(options.body).get('grant_type');
    if (grant === 'refresh_token' && renewing && !refreshAttempted) {
      refreshAttempted = true;
      stage = 'session refresh';
    } else if (grant !== 'authorization_code' || renewing) {
      throw new Error('Unexpected or repeated token grant');
    }
  } else if (renewing && (!refreshed || !url.pathname.startsWith('/api/customer/v1/me/'))) {
    throw new Error('Only the selected account reads may follow refresh');
  } else if (!renewing && (stage === 'credits read' || stage === 'memberships read')) {
    throw new Error('Read must wait for verified refresh');
  }
  if (live && count > 0) await delay(250);
  responseStatus = undefined;
  count++;
  const res = live
    ? await transport(url, { ...options, redirect: 'manual', signal: AbortSignal.timeout(15000) })
    : replay(url, method, options);
  responseStatus = res.status;
  console.log(method + ' ' + url.pathname + ' HTTP ' + responseStatus);
  if ((stage === 'token exchange' || stage === 'session refresh') && !res.ok) {
    tokenRefusal = await describeTokenRefusal(res);
  }
  if (res.status === 401) stopped = true;
  if (stage === 'credential submission' && res.status === 200) loginPageSignal = await describeLoginPage(res);
  const rateLimit = res.status === 429 ||
    [...res.headers.keys()].some((name) => name === 'retry-after' || name.startsWith('x-ratelimit-'));
  if (rateLimit || res.status === 403 || res.headers.get('cf-mitigated') === 'challenge') {
    stopped = true;
    redirectRefusal = rateLimit ? 'provider rate-limit signal' : 'provider refusal or challenge';
    throw new Error('Provider refusal or rate-limit signal');
  }
  const location = res.headers.get('location');
  if (res.status >= 300 && res.status < 400 && !location) {
    stopped = true;
    redirectRefusal = 'redirect Location absent';
    throw new Error('Missing authorization redirect');
  }
  if (location) {
    let next;
    try { next = new URL(location, url); }
    catch {
      stopped = true;
      redirectRefusal = 'redirect Location malformed';
      throw new Error('Malformed authorization redirect');
    }
    const isCodeCallback = Boolean(next.searchParams.get('code')) &&
      next.origin + next.pathname === callback && !next.username && !next.password;
    if (!isCodeCallback && (next.searchParams.has('code') || !isAllowed(next, 'GET'))) {
      stopped = true;
      redirectRefusal = describeRedirect(next);
      throw new Error('Unexpected authorization redirect');
    }
  }
  if (method === 'GET' && url.pathname === '/auth/login/' && res.ok) {
    const type = res.headers.get('content-type') || '';
    const html = type.includes('text/html') ? await res.clone().text() : '';
    if (!hasSignInControls(html)) {
      stopped = true;
      throw new Error('Expected sign-in form not found');
    }
  }
  if (res.ok && (stage === 'credits read' || stage === 'memberships read')) {
    const payload = await res.clone().json();
    if (!Array.isArray(payload?.results)) throw new Error('Unexpected account response shape');
  }
  if (res.ok && readingAccount) {
    const payload = await res.clone().json();
    const valid = stage === 'class eligibility' ? Array.isArray(payload?.user_payment_options) : Array.isArray(payload?.results);
    if (!valid) throw new Error('Unexpected provider response shape');
  }
  return res;
}

async function checkRenewal(userId, initialProfileId) {
  const session = db.getUserSession(userId, gymId);
  const provider = require('../../../server/providers').getProvider(gymId);
  stage = 'session refresh setup';
  responseStatus = undefined;
  assert.ok(session?.refreshToken);
  assert.ok(initialProfileId != null && initialProfileId !== '');
  renewing = true;
  // No email or password here. The real adapter cannot fall back to logging in again.
  let fresh;
  try {
    fresh = await provider.refreshSession(session);
  } catch (err) {
    if (replayRenewalRefusal) {
      assert.equal(stage, 'session refresh');
      assert.equal(responseStatus, 401);
      assert.equal(count, 7);
      console.log('PASS: offline refresh refusal made no fallback login or profile call');
    }
    throw err;
  }
  assert.ok(refreshAttempted && fresh?.accessToken);
  refreshed = true;
  console.log('PASS ' + gymId + ': refresh-token grant accepted; no fallback login');
  const profile = await provider.getProfile(fresh);
  assert.equal(profile.id, String(initialProfileId));
  assert.ok(Array.isArray(await provider.getCredits(fresh)));
  assert.ok(Array.isArray(await provider.getMemberships(fresh)));
  console.log('PASS ' + gymId + ': refreshed session read the same account profile, credits and memberships');
}

async function checkAccountReads(userId) {
  const provider = require('../../../server/providers').getProvider(gymId);
  const session = db.getUserSession(userId, gymId);
  stage = 'account read setup';
  responseStatus = undefined;
  assert.ok(session?.accessToken);
  readingAccount = true;
  const { user } = await provider.getClassPaymentOptions(target.londonClassId, session);
  const eligible = user.some(option => option?.id && !option.error_code && !option.error_message);
  console.log('PASS ' + gymId + ': class eligibility read; usable option on sampled class: ' + (eligible ? 'yes' : 'no'));
  const upcoming = await provider.readUpcomingReservations(session);
  assert.ok(Array.isArray(upcoming));
  console.log('PASS ' + gymId + ': upcoming reservation list read and parsed');
  const history = await provider.listBookingHistory(session, { sinceDate, onCoverage: coverage => assert.equal(coverage.limited, false) });
  assert.ok(Array.isArray(history));
  console.log('PASS ' + gymId + ': recent class history read and parsed');
}

async function run() {
  if (process.argv.length > 4 || !target || (!verifyRenewal && !verifyAccountReads && !['--check', '--check-401', '--check-redirect', '--live'].includes(mode))) throw new Error('Invalid gym or mode');
  if (process.versions.node.split('.')[0] !== '22') throw new Error('Node 22 required');

  process.env.DB_PATH = ':memory:';
  process.env.NODE_ENV = 'production'; // Disable fixture-email login shortcuts.
  process.env.LOG_LEVEL = 'error';
  process.env.ENCRYPTION_KEY = randomBytes(32).toString('hex');
  process.env.JWT_SECRET = randomBytes(32).toString('hex');
  global.fetch = restrictedFetch;

  const gym = require('../../../server/gyms.config').getGymConfig(gymId);
  assert.equal(gym.enabled, false);
  assert.equal(gym.tenant, target.tenant);
  assert.equal(gym.oauthBaseUrl, origin + '/o');
  assert.equal(gym.apiBaseUrl, origin + '/api/customer/v1');
  assert.equal(gym.clientId, clientId);
  assert.equal(gym.redirectUri, callback);
  assert.equal(gym.scope, scope);
  gym.enabled = true; // Process-local registry only; the source config remains disabled.

  db = require('../../../server/db');
  const auth = require('../../../server/auth');
  const userId = db.createAccount('one-shot-link@fixture.invalid', randomBytes(24).toString('hex'));
  stage = 'private credential entry';
  const [email, password] = await credentials();
  let linked;
  try {
    linked = await auth.linkGymAccount(userId, gymId, email, password, false);
  } catch (err) {
    if (replayLoginPage) {
      assert.equal(stage, 'credential submission');
      assert.equal(responseStatus, 200);
      assert.equal(count, 3);
      assert.ok(!db.getUserGym(userId, gymId));
      assert.equal(refreshAttempted, false);
      console.log('PASS: offline 200 replay stopped before link, token exchange or renewal');
    }
    if (replayRefusal) {
      assert.equal(stage, 'token exchange');
      assert.equal(responseStatus, 401);
      assert.equal(count, 5);
      assert.ok(!db.getUserGym(userId, gymId));
      console.log('PASS: offline 401 replay left no linked account');
    }
    if (replayRedirectRefusal) {
      assert.equal(stage, 'credential submission');
      assert.equal(responseStatus, 302);
      assert.equal(count, 3);
      assert.ok(!db.getUserGym(userId, gymId));
      console.log('PASS: offline redirect refusal left no linked account');
    }
    throw err;
  }
  stage = 'local link verification';
  responseStatus = undefined;
  assert.equal(linked?.gym_id, gymId);
  const record = db.getUserGym(userId, gymId);
  assert.equal(record.remember_login, 0);
  assert.equal(record.gym_email, null);
  assert.equal(record.encrypted_password, null);
  assert.ok(db.getUserSession(userId, gymId)?.accessToken);
  console.log(live
    ? 'PASS ' + gymId + ': linked and read profile in memory; no remembered credentials or persistent database'
    : 'PASS ' + gymId + ': offline replay through actual adapter and linkGymAccount; no live HTTP or persistent data');
  if (verifyRenewal) {
    const profile = JSON.parse(record.profile_json || '{}');
    await checkRenewal(userId, profile.id);
  }
  if (verifyAccountReads) await checkAccountReads(userId);
}

run().catch(() => {
  // Provider errors can contain credentials or session data. Never print the
  // original error, response description, header value or redirect URL.
  const http = responseStatus === undefined ? '' : ' (HTTP ' + responseStatus + ')';
  const diagnostic = tokenRefusal || redirectRefusal || loginPageSignal;
  const details = diagnostic ? ' ' + diagnostic + '.' : '';
  const setup = count === 0 ? ' Use Node 22 and an interactive terminal for --live.' : '';
  console.error('FAIL: ' + (target?.label ?? 'candidate') + ' link stopped at ' + stage + http + ' after ' + count
    + ' requests.' + details + setup);
  process.exitCode = 1;
}).finally(() => {
  db?.db.close();
  global.fetch = transport;
});
