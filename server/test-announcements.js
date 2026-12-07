// What's New: admin create/edit/publish/unpublish, latest-only, per-account dismissal, auth required,
// plain-text sanitising, validation, deletion cascade.
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'a'.repeat(64);
process.env.DB_PATH = ':memory:';
process.env.ADMIN_PASSWORD = 'scratch-admin-pw';
process.env.JWT_SECRET = 'scratch-jwt';

const assert = require('assert');
const http = require('http');
const express = require('express');
const jwt = require('jsonwebtoken');
const USER_SECRET = require('./secrets').userJwtSecret();
const db = require('./db');
const announcements = require('./announcements');
const adminRouter = require('./admin');

const app = express();
app.use(express.json());
app.use('/api', announcements.router);
app.use('/api/admin', adminRouter);

function request(port, method, path, { body, token } = {}) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const req = http.request({ port, method, path, headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(data ? { 'content-length': Buffer.byteLength(data) } : {}),
    } }, (res) => {
      const chunks = []; res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        let json = null; try { json = JSON.parse(Buffer.concat(chunks).toString()); } catch { /* not json */ }
        resolve({ status: res.statusCode, body: json });
      });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

(async () => {
  const server = app.listen(0);
  const port = server.address().port;
  try {
    const mk = (email) => {
      const id = Number(db.createAccount(email, 'pw-123456789'));
      return { id, token: jwt.sign({ userId: id, tv: db.getTokenVersion(id) || 0 }, USER_SECRET, { expiresIn: '1h' }) };
    };
    const alice = mk('alice-wn@example.com');
    const bob = mk('bob-wn@example.com');
    let r = await request(port, 'POST', '/api/admin/login', { body: { password: 'scratch-admin-pw' } });
    assert.strictEqual(r.status, 200);
    const admin = r.body.token;

    // --- auth required everywhere ---
    for (const [m, p] of [['GET', '/api/whats-new'], ['POST', '/api/whats-new/1/dismiss']]) {
      r = await request(port, m, p);
      assert.ok(r.status === 401 || r.status === 403, `${m} ${p} unauthenticated rejected (${r.status})`);
    }
    for (const [m, p] of [['GET', '/api/admin/whats-new'], ['POST', '/api/admin/whats-new'], ['PATCH', '/api/admin/whats-new/1'],
      ['POST', '/api/admin/whats-new/1/publish'], ['POST', '/api/admin/whats-new/1/unpublish']]) {
      r = await request(port, m, p, { body: { title: 'x', summary: 'y' } });
      assert.strictEqual(r.status, 401, `${m} ${p} needs an admin token`);
      r = await request(port, m, p, { token: alice.token, body: { title: 'x', summary: 'y' } });
      assert.strictEqual(r.status, 403, `${m} ${p} rejects a member token`);
    }

    // --- nothing shows before publish ---
    r = await request(port, 'GET', '/api/whats-new', { token: alice.token });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.announcement, null);

    // --- validation ---
    r = await request(port, 'POST', '/api/admin/whats-new', { token: admin, body: { title: '  ', summary: '' } });
    assert.strictEqual(r.status, 400);
    assert.ok(r.body.errors.title && r.body.errors.summary);
    r = await request(port, 'POST', '/api/admin/whats-new', { token: admin, body: { title: 'x'.repeat(81), summary: 's' } });
    assert.ok(r.body.errors.title, 'title cap');
    r = await request(port, 'POST', '/api/admin/whats-new', { token: admin, body: { title: 't', summary: 's', body: 'b'.repeat(4001) } });
    assert.ok(r.body.errors.body, 'body cap');
    assert.strictEqual(announcements.list().length, 0, 'invalid input stores nothing');

    // --- create (draft), hostile text kept as inert plain text, controls stripped ---
    const hostile = '<img src=x onerror=alert(1)> & "quotes"';
    r = await request(port, 'POST', '/api/admin/whats-new', { token: admin, body: { title: 'First', summary: hostile, body: 'Para one\r\n\r\n\r\n\r\nPara\u0000 two\u202e' } });
    assert.strictEqual(r.status, 201);
    const a1 = r.body.announcement;
    assert.strictEqual(a1.published, false);
    assert.strictEqual(a1.publishedAt, null);
    assert.strictEqual(a1.summary, hostile, 'text is stored verbatim (the client escapes on render)');
    assert.strictEqual(a1.body, 'Para one\n\nPara two', 'CRLF normalised, blank runs collapsed, controls stripped');
    r = await request(port, 'GET', '/api/whats-new', { token: alice.token });
    assert.strictEqual(r.body.announcement, null, 'a draft never shows');
    assert.strictEqual((await request(port, 'POST', `/api/whats-new/${a1.id}/dismiss`, { token: alice.token })).status, 404, 'cannot dismiss a draft');

    // --- edit ---
    r = await request(port, 'PATCH', `/api/admin/whats-new/${a1.id}`, { token: admin, body: { title: 'First, edited' } });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.announcement.title, 'First, edited');
    assert.strictEqual(r.body.announcement.summary, hostile, 'untouched fields kept');
    assert.strictEqual((await request(port, 'PATCH', `/api/admin/whats-new/${a1.id}`, { token: admin, body: { title: '' } })).status, 400);
    assert.strictEqual((await request(port, 'PATCH', '/api/admin/whats-new/9999', { token: admin, body: { title: 'x' } })).status, 404);

    // --- publish, then served ---
    r = await request(port, 'POST', `/api/admin/whats-new/${a1.id}/publish`, { token: admin });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.announcement.published, true);
    r = await request(port, 'GET', '/api/whats-new', { token: alice.token });
    assert.strictEqual(r.body.announcement.id, a1.id);
    assert.strictEqual(r.body.announcement.title, 'First, edited');

    // --- latest only ---
    r = await request(port, 'POST', '/api/admin/whats-new', { token: admin, body: { title: 'Second', summary: 'two' } });
    const a2 = r.body.announcement;
    await request(port, 'POST', `/api/admin/whats-new/${a2.id}/publish`, { token: admin });
    r = await request(port, 'GET', '/api/whats-new', { token: alice.token });
    assert.strictEqual(r.body.announcement.id, a2.id, 'newest published wins');
    assert.deepStrictEqual(Object.keys(r.body.announcement).sort(), ['body', 'createdAt', 'id', 'published', 'publishedAt', 'summary', 'title', 'updatedAt']);

    // --- dismissal is per account and idempotent ---
    assert.strictEqual((await request(port, 'POST', `/api/whats-new/${a2.id}/dismiss`, { token: alice.token })).status, 200);
    assert.strictEqual((await request(port, 'POST', `/api/whats-new/${a2.id}/dismiss`, { token: alice.token })).status, 200, 'idempotent');
    assert.strictEqual(db.db.prepare('SELECT COUNT(*) n FROM announcement_dismissals').get().n, 1);
    assert.strictEqual((await request(port, 'GET', '/api/whats-new', { token: alice.token })).body.announcement, null, 'dismissed for alice');
    assert.strictEqual((await request(port, 'GET', '/api/whats-new', { token: bob.token })).body.announcement.id, a2.id, 'bob still sees it');
    assert.strictEqual((await request(port, 'POST', '/api/whats-new/9999/dismiss', { token: bob.token })).status, 404);

    // --- unpublishing the newest falls back to the previous published one (alice never dismissed it) ---
    r = await request(port, 'POST', `/api/admin/whats-new/${a2.id}/unpublish`, { token: admin });
    assert.strictEqual(r.body.announcement.published, false);
    assert.strictEqual((await request(port, 'GET', '/api/whats-new', { token: bob.token })).body.announcement.id, a1.id);
    assert.strictEqual((await request(port, 'GET', '/api/whats-new', { token: alice.token })).body.announcement.id, a1.id);

    // --- a newer post shows again after a dismissal ---
    await request(port, 'POST', `/api/whats-new/${a1.id}/dismiss`, { token: alice.token });
    assert.strictEqual((await request(port, 'GET', '/api/whats-new', { token: alice.token })).body.announcement, null);
    await request(port, 'POST', `/api/admin/whats-new/${a2.id}/publish`, { token: admin });
    assert.strictEqual((await request(port, 'GET', '/api/whats-new', { token: alice.token })).body.announcement, null, 'a2 was dismissed already');
    r = await request(port, 'POST', '/api/admin/whats-new', { token: admin, body: { title: 'Third', summary: 'three' } });
    await request(port, 'POST', `/api/admin/whats-new/${r.body.announcement.id}/publish`, { token: admin });
    assert.strictEqual((await request(port, 'GET', '/api/whats-new', { token: alice.token })).body.announcement.title, 'Third', 'a newer post shows to a user who dismissed older ones');

    // --- admin list includes drafts ---
    r = await request(port, 'GET', '/api/admin/whats-new', { token: admin });
    assert.strictEqual(r.body.announcements.length, 3);
    assert.strictEqual(r.body.announcements[0].title, 'Third');

    // --- audit trail, deleting the account removes its dismissals ---
    const audits = db.listAdminAudit({ limit: 100 }).map((e) => e.action);
    for (const a of ['whats-new.create', 'whats-new.update', 'whats-new.publish', 'whats-new.unpublish']) assert.ok(audits.includes(a), a);
    db.deleteUser(alice.id);
    assert.strictEqual(db.db.prepare('SELECT COUNT(*) n FROM announcement_dismissals WHERE user_id = ?').get(alice.id).n, 0);

    console.log('announcements: all assertions passed');
  } finally {
    server.close();
  }
})().catch((err) => { console.error(err); process.exit(1); });
