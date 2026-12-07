// What's New announcements (WN-1).
//
// The ONLY reader/writer of the `announcements` and `announcement_dismissals` tables.
// Posts are published by hand (admin form or the scripts/whats-new.js CLI), not per version.
// Only the newest published post is ever served to members, and a dismissal is per ACCOUNT
// (D2), so dismissing on one device hides it on every device. Republishing a post bumps its
// published_at, so it counts as new again and shows to everyone who dismissed the old copy
// (dismissals are per post id, so a NEWER post always shows; the same post does not).
//
// Text is stored as plain text. The body is paragraphs separated by blank lines; no HTML or
// markdown is interpreted anywhere. Controls are stripped on write; the client renders with
// textContent or the one escapeHtml (AGENTS.md invariant 8).

const express = require('express');
const db = require('./db');
const { authenticateToken } = require('./auth');
const { log } = require('./logger');

const LIMITS = { title: 80, summary: 200, body: 4000 };

const CONTROLS = new RegExp('[\\u0000-\\u0008\\u000b\\u000c\\u000e-\\u001f\\u007f\\u200b-\\u200f\\u2028\\u2029\\u202a-\\u202e\\u2066-\\u2069]', 'g');

function clean(v) {
  return typeof v === 'string' ? v.replace(/\r\n?/g, '\n').replace(CONTROLS, '').trim() : '';
}

/** Validate create/edit input. `partial` (PATCH) validates only the fields present. */
function validate(input = {}, { partial = false } = {}) {
  const errors = {};
  const value = {};
  const has = (k) => Object.prototype.hasOwnProperty.call(input, k);
  const single = (k, max, required) => {
    if (partial && !has(k)) return;
    const v = clean(input[k]).replace(/\s+/g, ' ');
    if (!v && required) errors[k] = `Add a ${k}.`;
    else if (v.length > max) errors[k] = `Keep the ${k} under ${max} characters.`;
    else value[k] = v;
  };
  single('title', LIMITS.title, true);
  single('summary', LIMITS.summary, true);
  if (!partial || has('body')) {
    const body = clean(input.body).replace(/\n{3,}/g, '\n\n');
    if (body.length > LIMITS.body) errors.body = `Keep the body under ${LIMITS.body} characters.`;
    else value.body = body;
  }
  if (partial && !Object.keys(value).length && !Object.keys(errors).length) errors.body = 'Nothing to change.';
  return Object.keys(errors).length ? { errors } : { value };
}

function shape(row) {
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    summary: row.summary,
    body: row.body,
    published: !!row.published_at,
    publishedAt: row.published_at || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const get = (id) => db.db.prepare('SELECT * FROM announcements WHERE id = ?').get(id);

/** Admin list: drafts included, newest first. */
function list() {
  return db.db.prepare('SELECT * FROM announcements ORDER BY id DESC').all().map(shape);
}

function create(input, now = Date.now()) {
  const { value, errors } = validate(input);
  if (errors) return { errors };
  const ts = new Date(now).toISOString();
  const info = db.db.prepare('INSERT INTO announcements (title, summary, body, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
    .run(value.title, value.summary, value.body, ts, ts);
  return { announcement: shape(get(Number(info.lastInsertRowid))) };
}

function update(id, input, now = Date.now()) {
  if (!get(id)) return { notFound: true };
  const { value, errors } = validate(input, { partial: true });
  if (errors) return { errors };
  const keys = Object.keys(value);
  db.db.prepare(`UPDATE announcements SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`)
    .run(...keys.map((k) => value[k]), new Date(now).toISOString(), id);
  return { announcement: shape(get(id)) };
}

/** Publish (or republish: the time is bumped so it becomes the newest). */
function publish(id, now = Date.now()) {
  if (!get(id)) return { notFound: true };
  const ts = new Date(now).toISOString();
  db.db.prepare('UPDATE announcements SET published_at = ?, updated_at = ? WHERE id = ?').run(ts, ts, id);
  return { announcement: shape(get(id)) };
}

function unpublish(id, now = Date.now()) {
  if (!get(id)) return { notFound: true };
  db.db.prepare('UPDATE announcements SET published_at = NULL, updated_at = ? WHERE id = ?').run(new Date(now).toISOString(), id);
  return { announcement: shape(get(id)) };
}

/** The newest published post, or null if none or this account already dismissed it. */
function currentFor(userId) {
  const row = db.db.prepare(`SELECT a.* FROM announcements a
    WHERE a.published_at IS NOT NULL
      AND a.id = (SELECT id FROM announcements WHERE published_at IS NOT NULL ORDER BY published_at DESC, id DESC LIMIT 1)
      AND NOT EXISTS (SELECT 1 FROM announcement_dismissals d WHERE d.announcement_id = a.id AND d.user_id = ?)`).get(userId);
  return row ? shape(row) : null;
}

/** Idempotent. Returns false when the post is unknown or not published. */
function dismiss(userId, id, now = Date.now()) {
  const row = get(id);
  if (!row || !row.published_at) return false;
  db.db.prepare('INSERT OR IGNORE INTO announcement_dismissals (user_id, announcement_id, dismissed_at) VALUES (?, ?, ?)')
    .run(userId, id, new Date(now).toISOString());
  return true;
}

// Member routes (mounted at /api). Admin routes live in admin.js and call the functions above.
const router = express.Router();

router.get('/whats-new', authenticateToken, (req, res) => {
  try {
    res.set('Cache-Control', 'no-store');
    res.json({ announcement: currentFor(req.userId) });
  } catch (err) {
    log.error('whats-new read failed', { component: 'announcements', err });
    res.status(500).json({ message: 'Could not load What\'s New.' });
  }
});

router.post('/whats-new/:id/dismiss', authenticateToken, (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isInteger(id) || !dismiss(req.userId, id)) return res.status(404).json({ message: 'Not found.' });
  res.json({ ok: true });
});

module.exports = { router, validate, list, get, create, update, publish, unpublish, currentFor, dismiss, shape, LIMITS };
