import { api } from '../api.js';
import { COPY } from '../copy.js';
import { escapeHtml as esc } from '../escape-html.js';
import { icon } from './cards.js';

// WN-1 (WP11): the What's New card at the top of Home. One post at a time, plain text, shown
// collapsed (title + short summary + "Read more") and expandable. Dismissal is per account on
// the server; this module keeps a device copy so repeat visits paint with no layout jump.

const CACHE_KEY = 'appWhatsNew';
const PENDING_KEY = 'appWhatsNewDismiss';
const userKey = (base) => {
  let uid = '';
  try { uid = localStorage.getItem('appUserId') || ''; } catch (_) { /* no storage */ }
  return `${base}:${uid}`;
};

/** The last answer for this account: undefined = never asked, null = no post, else the post. */
export function readCachedPost() {
  try {
    const raw = localStorage.getItem(userKey(CACHE_KEY));
    if (raw == null) return undefined;
    const value = JSON.parse(raw);
    return value && typeof value === 'object' && value.id != null ? value : null;
  } catch (_) { return undefined; }
}
export function writeCachedPost(post) {
  try { localStorage.setItem(userKey(CACHE_KEY), JSON.stringify(post || null)); } catch (_) { /* device cache only */ }
}
export function readPending() {
  try {
    const list = JSON.parse(localStorage.getItem(userKey(PENDING_KEY)) || '[]');
    return Array.isArray(list) ? list.map(String) : [];
  } catch (_) { return []; }
}
function writePending(ids) {
  try {
    if (ids.length) localStorage.setItem(userKey(PENDING_KEY), JSON.stringify(ids));
    else localStorage.removeItem(userKey(PENDING_KEY));
  } catch (_) { /* best effort */ }
}
export function addPending(id) {
  const ids = readPending();
  if (!ids.includes(String(id))) writePending([...ids, String(id)]);
}
export function removePending(id) { writePending(readPending().filter((x) => x !== String(id))); }

/** Pure: a post that was dismissed here (server call may still be retrying) never shows. */
export function visiblePost(post, pending = []) {
  if (!post || post.id == null) return null;
  return pending.includes(String(post.id)) ? null : post;
}

/** Pure: plain-text body -> paragraphs (blank-line separated), trimmed, empties dropped. */
export function bodyParagraphs(body) {
  return String(body ?? '').replace(/\r\n?/g, '\n').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
}

/** Pure: the card body markup. Every server string goes through the one escapeHtml. */
export function whatsNewMarkup(post) {
  const id = String(post.id);
  const paras = bodyParagraphs(post.body);
  const panelId = `wn-panel-${id}`;
  const panel = paras.length
    ? `<div class="wn-panel" id="${esc(panelId)}" data-wn-panel inert><div class="wn-panel-clip"><div class="wn-body">${paras.map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('')}</div></div></div>`
    : '';
  const more = paras.length
    ? `<span class="wn-more"><span class="wn-more-label" data-wn-label>${esc(COPY.whatsNew.readMore)}</span><span class="wn-chevron" aria-hidden="true">${icon('chevron', 16)}</span></span>`
    : '';
  const head = `<span class="wn-post-title">${esc(post.title)}</span>${post.summary ? `<span class="wn-summary">${esc(post.summary)}</span>` : ''}${more}`;
  const toggle = paras.length
    ? `<button type="button" class="wn-toggle" aria-expanded="false" aria-controls="${esc(panelId)}" data-wn-toggle>${head}</button>`
    : `<div class="wn-toggle wn-toggle-static">${head}</div>`;
  return `<div class="wn-card" data-announcement-id="${esc(id)}">${toggle}${panel}</div>`;
}

const reducedMotion = () => {
  try { return !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches; } catch (_) { return false; }
};

/** Animate a Home section in (from nothing) or out (to nothing) without jumping content. */
function animateSection(section, direction, done) {
  if (reducedMotion() || typeof section.animate !== 'function') { done?.(); return; }
  const full = section.getBoundingClientRect().height;
  const collapsed = { height: '0px', opacity: 0, paddingTop: '0px', paddingBottom: '0px', overflow: 'hidden' };
  const open = { height: `${full}px`, opacity: 1, overflow: 'hidden' };
  const frames = direction === 'in' ? [collapsed, open] : [open, collapsed];
  const anim = section.animate(frames, { duration: 260, easing: 'cubic-bezier(.25, 1, .5, 1)', fill: direction === 'out' ? 'forwards' : 'none' });
  anim.onfinish = () => { done?.(); };
  anim.oncancel = () => { done?.(); };
}

export function setExpanded(card, expanded) {
  const toggle = card.querySelector('[data-wn-toggle]');
  const panel = card.querySelector('[data-wn-panel]');
  if (!toggle || !panel) return;
  toggle.setAttribute('aria-expanded', expanded ? 'true' : 'false');
  card.classList.toggle('is-expanded', expanded);
  if (expanded) panel.removeAttribute('inert'); else panel.setAttribute('inert', '');
  const label = toggle.querySelector('[data-wn-label]');
  if (label) label.textContent = expanded ? COPY.whatsNew.showLess : COPY.whatsNew.readMore;
}

// Dismiss: hide at once (the answer is already remembered on this device), then tell the
// server, retrying quietly. A failure never re-shows the card.
const retryTimers = new Map();
export async function sendDismiss(id, attempt = 0) {
  clearTimeout(retryTimers.get(String(id)));
  try {
    await api.dismissWhatsNew(id);
    removePending(id);
  } catch (_) {
    if (attempt < 5) retryTimers.set(String(id), setTimeout(() => sendDismiss(id, attempt + 1), Math.min(30000, 2000 * 2 ** attempt)));
    // Still pending in storage: the next Home load flushes it.
  }
}
function flushPending() { readPending().forEach((id) => { if (!retryTimers.has(String(id))) sendDismiss(id); }); }

export function dismissPost(id, section) {
  addPending(id);
  const cached = readCachedPost();
  if (cached && String(cached.id) === String(id)) writeCachedPost(null);
  const hide = () => {
    if (section) {
      section.hidden = true;
      section.dataset.widgetState = 'hidden';
      section.querySelector('[data-widget-body]')?.replaceChildren();
    }
  };
  if (section) animateSection(section, 'out', hide); else hide();
  sendDismiss(id);
}

// A repeat visit answers from the device copy (no wait, no layout jump) and checks the server
// in the background; a changed answer repaints Home through app-whats-new-changed.
function revalidate(cached) {
  api.getWhatsNew().then((fresh) => {
    const same = (fresh ? String(fresh.id) : null) === (cached ? String(cached.id) : null)
      && (!fresh || (fresh.title === cached.title && fresh.summary === cached.summary && fresh.body === cached.body));
    writeCachedPost(fresh);
    if (!same) window.dispatchEvent(new CustomEvent('app-whats-new-changed'));
  }).catch(() => { /* offline: keep what we have */ });
}

export const homeWhatsNewWidget = {
  id: 'whats-new', order: 5, title: () => COPY.whatsNew.title,
  hiddenWhileLoading: true, hideOnError: true,
  headerAction() {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'wn-dismiss';
    button.setAttribute('aria-label', COPY.whatsNew.dismiss);
    button.innerHTML = icon('close', 16);
    button.addEventListener('click', () => {
      const id = button.dataset.announcementId;
      if (id) dismissPost(id, button.closest('.home-widget'));
    });
    return button;
  },
  updateHeaderAction(slot, _ctx, data) {
    const button = slot.querySelector('.wn-dismiss');
    if (button && data) button.dataset.announcementId = String(data.post.id);
  },
  async load() {
    flushPending();
    const cached = readCachedPost();
    if (cached !== undefined) {
      revalidate(cached);
      const post = visiblePost(cached, readPending());
      return post ? { post, fresh: false } : null;
    }
    try {
      const post = await api.getWhatsNew();
      writeCachedPost(post);
      const shown = visiblePost(post, readPending());
      return shown ? { post: shown, fresh: true } : null;
    } catch (_) { return null; }
  },
  dataSignature: (d) => (d ? { post: d.post } : null),
  isHidden: (d) => !d,
  render(el, d) {
    el.innerHTML = whatsNewMarkup(d.post);
    const card = el.querySelector('.wn-card');
    card.querySelector('[data-wn-toggle]')?.addEventListener('click', () => setExpanded(card, !card.classList.contains('is-expanded')));
    if (d.fresh) {
      const section = el.closest('.home-widget');
      if (section) animateSection(section, 'in');
    }
  },
};
