process.env.ENCRYPTION_KEY ||= 'a'.repeat(64);
process.env.DB_PATH = ':memory:';
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'account-history-test';
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const db = require('./db');
const testkit = require('./testkit');
const history = require('./class-history');
async function main() {
  const owner = testkit.createUser(db, 'history-owner@test.local', 'enc:pw');
  const other = testkit.createUser(db, 'history-other@test.local', 'enc:pw');
  db.linkGym(owner, 'jab-boxing', { encryptedPassword: 'enc:pw' });
  const e = (bookingId, eventId, status = 'unconfirmed') => ({ bookingId, eventId, status, startAt: '2025-01-01T10:00:00Z', name: bookingId });
  history.upsertEntries(owner, 'psycle-london', [e('self', 'shared', 'attended'), e('guest', 'shared', 'unconfirmed'), e('fallback', null), e('cancelled', 'cancelled', 'cancelled'), e('seat1', 'multi', 'attended'), e('seat2', 'multi', 'attended')]);
  history.upsertEntries(owner, 'jab-boxing', [e('same-id', 'shared')]);
  history.upsertEntries(other, 'psycle-london', [e('secret', 'secret')]);
  const all = []; let cursor;
  do { const page = history.listAccountHistory(owner, { limit: 1, cursor, refresh: false }); all.push(...page.history); cursor = page.nextCursor; } while (cursor);
  assert.equal(all.length, 5); assert.equal(new Set(all.map(x => `${x.gymId}:${x.bookingId}`)).size, 5);
  assert.equal(all.find(x => x.eventId === 'multi').status, 'unconfirmed');
  assert.equal(all.find(x => x.gymId === 'psycle-london' && x.eventId === 'shared').status, 'unconfirmed');
  assert.equal(history.listAccountHistory(owner, { status: 'cancelled', limit: 1, refresh: false }).history.length, 1);
  assert.equal(history.listAccountHistory(owner, { gymId: 'jab-boxing', refresh: false }).history.length, 1);
  assert.throws(() => history.listAccountHistory(owner, { cursor: 'junk', refresh: false }), /Invalid cursor/);
  db.db.prepare('DELETE FROM user_gyms WHERE user_id=? AND gym_id=?').run(owner, 'jab-boxing');
  assert.equal(history.listAccountHistory(owner, { refresh: false }).history.length, 4);
  db.db.prepare("UPDATE user_gyms SET status='needs_relogin' WHERE user_id=? AND gym_id=?").run(owner, 'psycle-london');
  const disconnected = history.listAccountHistory(owner, { refresh: false });
  assert.equal(disconnected.history.length, 4); assert.equal(disconnected.coverage[0].reconnect, true);
  const app = express(); app.use('/api', require('./routes-normalized')); const server = app.listen(0, '127.0.0.1'); await new Promise(r => server.once('listening', r));
  try {
    const url = `http://127.0.0.1:${server.address().port}/api/history/all`;
    assert.equal((await fetch(url)).status, 401);
    const res = await fetch(url, { headers: { authorization: `Bearer ${jwt.sign({userId: owner}, process.env.JWT_SECRET)}` } });
    assert.equal(res.status, 200); assert.equal(res.headers.get('cache-control'), 'private, no-store');
    assert.ok(!JSON.stringify(await res.json()).includes('secret'));
    const bad = await fetch(`${url}?cursor=invalid`, { headers: { authorization: `Bearer ${jwt.sign({userId: owner}, process.env.JWT_SECRET)}` } });
    assert.equal(bad.status, 400);
  } finally { await new Promise(r => server.close(r)); }
  console.log('PASS account history: stable cursor ties, multiseat uncertainty, filters, gym and account isolation, unlink, authentication');
}
main().then(() => process.exit(0)).catch(e => { console.error(e.message); process.exit(1); });
