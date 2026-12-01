'use strict';
/* Vintage Advertising client portal: shared helpers.
   Talks only to the Vintage API with the va_portal cookie. No keys live in this code.
   All text is inserted with textContent (never as HTML), so nothing the API returns can run as script. */

const API = (window.PORTAL_CONFIG && window.PORTAL_CONFIG.apiBase || '').replace(/\/$/, '');
const $ = (s, r = document) => r.querySelector(s);

/* ---------- tiny DOM builder ---------- */
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v == null) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'value') e.value = v;
    else if (k === 'checked') e.checked = !!v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) e.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return e;
}

/* replaceChildren turns null into the word "null"; skip empty values instead */
(function () {
  const original = Element.prototype.replaceChildren;
  Element.prototype.replaceChildren = function (...kids) { return original.apply(this, kids.flat(Infinity).filter((k) => k != null && k !== false)); };
})();

/* ---------- formatting ---------- */
const money = (amount, cur) => {
  const n = Number(amount || 0);
  const s = n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (cur && cur !== 'USD' ? cur + ' ' : '$') + s;
};
const when = (s) => (s ? new Date(s).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '');
const day = (s) => (s ? new Date(s).toLocaleDateString(undefined, { dateStyle: 'medium' }) : '');
const cap = (s) => { s = String(s || '').replace(/_/g, ' '); return s.charAt(0).toUpperCase() + s.slice(1); };
const size = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');

const TONE = {
  paid: 'ok', verified: 'ok', active: 'ok', completed: 'ok', approved: 'ok', countersigned: 'ok', accepted: 'ok', delivered: 'ok', handover_completed: 'ok', closed: 'ok', done: 'ok', resolved: 'ok',
  unpaid: 'warn', due: 'warn', overdue: 'bad', rejected: 'bad', failed: 'bad', void: 'off', cancelled: 'off', declined: 'off', refunded: 'off',
  payment_reported: 'info', proof_submitted: 'info', under_verification: 'info', submitted: 'info', signed: 'info',
};
const pill = (status, label) => h('span', { class: 'pill ' + (TONE[status] || '') }, label || cap(status));

const PAY_LABEL = {
  unpaid: 'Awaiting your transfer', payment_reported: 'Transfer reported, we are checking', proof_submitted: 'Proof received, we are checking',
  under_verification: 'Being verified', verified: 'Paid and confirmed', rejected: 'Proof not accepted, please resend', refunded: 'Refunded',
};

/* ---------- messages ---------- */
let toastTimer;
function toast(msg, bad) {
  document.querySelectorAll('.toast').forEach((t) => t.remove());
  const t = h('div', { class: 'toast' + (bad ? ' bad' : ''), role: bad ? 'alert' : 'status' }, msg);
  document.body.append(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.remove(), 5000);
}

class ApiError extends Error {
  constructor(status, body) {
    super((body && body.message) || 'Something went wrong. Please try again.');
    this.status = status; this.code = body && body.error; this.fields = body && body.fields;
  }
}

/* ---------- network ---------- */
async function request(method, path, opts) {
  opts = opts || {};
  const headers = {};
  let body;
  if (opts.json !== undefined) { headers['content-type'] = 'application/json'; body = JSON.stringify(opts.json); }
  else if (opts.file) { headers['content-type'] = opts.file.type || 'application/octet-stream'; body = opts.file; }
  let res;
  try { res = await fetch(API + path, { method, credentials: 'include', headers, body }); }
  catch { throw new ApiError(0, { message: 'Cannot reach the server. Check your connection and try again.' }); }
  if (opts.blob && res.ok) return res.blob();
  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }
  if (!res.ok) {
    const e = new ApiError(res.status, data || {});
    if (res.status === 401 && !opts.quiet401 && typeof onSignedOut === 'function') onSignedOut();
    throw e;
  }
  return data;
}
const get = (p, o) => request('GET', p, o);
const post = (p, b) => request('POST', p, { json: b === undefined ? {} : b });
const patch = (p, b) => request('PATCH', p, { json: b });
const del = (p) => request('DELETE', p);

/** Error text for the person: the message, plus any per-field messages the server sent. */
function errText(e) {
  const f = e.fields ? Object.values(e.fields).filter((m) => !String(e.message).includes(m)).join(' ') : '';
  return (e.message || 'Something went wrong.') + (f ? ' ' + f : '');
}
function fail(e) { if (e instanceof ApiError && e.status === 401) return; toast(errText(e), true); }

/** Run an async action from a button: disables it meanwhile, shows any error as a toast. */
async function run(btn, fn) {
  if (btn) btn.disabled = true;
  try { return await fn(); } catch (e) { fail(e); } finally { if (btn) btn.disabled = false; }
}

/* ---------- files ---------- */
function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
/** Fetch a protected file (the cookie is needed) and save it. */
async function download(path, name) {
  const blob = await request('GET', path, { blob: true });
  saveBlob(blob, name);
}
/** PDFs open in a new tab. Anything else is saved, never opened, so it cannot run in this site. */
async function openPdf(path, name) {
  const blob = await request('GET', path, { blob: true });
  if (blob.type !== 'application/pdf') return saveBlob(blob, name);
  const url = URL.createObjectURL(blob);
  const w = window.open(url, '_blank', 'noopener');
  if (!w) saveBlob(blob, name);
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
const MAX_FILE = 5 * 1024 * 1024;
function checkFile(file, types) {
  if (!file) return 'Choose a file first.';
  if (file.size > MAX_FILE) return 'That file is too large (5 MB at most).';
  if (types && !types.includes(file.type)) return 'Please choose ' + (types.includes('application/pdf') ? 'a PNG, JPG, WebP or PDF file.' : 'a JPG, PNG or WebP image.');
  return '';
}
const IMG = ['image/jpeg', 'image/png', 'image/webp'];
const IMG_PDF = [...IMG, 'application/pdf'];

/* ---------- reusable pieces ---------- */
const section = (title, ...kids) => h('section', { class: 'card stack' }, title ? h('h2', {}, title) : null, ...kids);
const empty = (msg) => h('p', { class: 'muted' }, msg);
const kv = (k, v) => h('div', { class: 'kv' }, h('span', { class: 'muted' }, k), h('span', {}, v));
const back = (href, label) => h('a', { class: 'back', href }, '← ' + label);
function progressBar(pct, label) {
  const p = Math.max(0, Math.min(100, Number(pct) || 0));
  return h('div', { class: 'bar', role: 'progressbar', 'aria-valuenow': p, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': label || 'Progress' },
    h('i', { style: 'width:' + p + '%' }));
}
function field(label, input, hint) { return h('label', {}, label, input, hint ? h('span', { class: 'small-note' }, hint) : null); }
function copyable(text, label) {
  return h('button', { type: 'button', class: 'btn small', onclick: async (ev) => {
    try { await navigator.clipboard.writeText(text); toast((label || 'Copied') + ' copied.'); } catch { toast('Copy it by hand: ' + text); }
  } }, 'Copy');
}
/** A small modal-free confirmation: replaces a button with "Are you sure?" */
function confirmButton(label, onYes, cls) {
  const wrap = h('span', { class: 'row' });
  const start = () => {
    wrap.replaceChildren(h('span', { class: 'muted' }, 'Are you sure?'),
      h('button', { class: 'btn small danger', type: 'button', onclick: (ev) => run(ev.currentTarget, onYes) }, 'Yes'),
      h('button', { class: 'btn small', type: 'button', onclick: reset }, 'No'));
  };
  const reset = () => wrap.replaceChildren(h('button', { class: 'btn small ' + (cls || ''), type: 'button', onclick: start }, label));
  reset();
  return wrap;
}
