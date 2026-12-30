'use strict';
/* Entry point: signed-out screens (sign in, sign up, forgot, reset, confirm email, invitations), the router, the home page. */

let me = null;
let pendingInvite = null;
try { pendingInvite = sessionStorage.getItem('va_invite'); } catch { /* storage may be blocked */ }

/* ---------- signed-out screens ---------- */
function authScreen(title, ...kids) {
  $('#app').hidden = true; $('#auth').hidden = false;
  $('#authTitle').textContent = title;
  $('#authBody').replaceChildren(...kids);
  const first = $('#authBody input'); if (first) first.focus();
}
function onSignedOut() { if (me) { me = null; toast('You have been signed out. Please sign in again.', true); } showLogin(); }
const msgBox = () => h('p', { class: 'error', role: 'alert' });
const link = (text, fn) => h('button', { type: 'button', class: 'btn link', onclick: fn }, text);

function showLogin(notice) {
  me = null; window.__me = null;
  const email = h('input', { type: 'email', autocomplete: 'username', required: true });
  const pw = h('input', { type: 'password', autocomplete: 'current-password', required: true });
  const code = h('input', { inputmode: 'numeric', autocomplete: 'one-time-code' });
  const codeRow = field('Authenticator or recovery code', code); codeRow.hidden = true;
  const err = msgBox();
  authScreen('Sign in',
    notice ? h('div', { class: 'banner good inline' }, notice) : null,
    pendingInvite ? h('div', { class: 'banner info inline' }, 'Sign in (or create an account with the email address you were invited on) to join your organisation.') : null,
    h('form', { class: 'form', onsubmit: async (ev) => {
      ev.preventDefault(); err.textContent = '';
      const btn = ev.submitter; btn.disabled = true;
      try {
        const out = await request('POST', '/api/auth/login', { json: { email: email.value, password: pw.value, audience: 'portal', code: code.value || undefined }, quiet401: true });
        pw.value = ''; code.value = '';
        me = out.user; window.__me = me; showApp();
      } catch (e) {
        if (e.code === 'mfa_required') { codeRow.hidden = false; code.focus(); }
        err.textContent = e.code === 'wrong_site' ? 'Team accounts sign in at hq.vintageadvertising.online.' : errText(e);
      } finally { btn.disabled = false; }
    } }, field('Email', email), field('Password', pw), codeRow, err, h('button', { class: 'btn primary', type: 'submit' }, 'Sign in')),
    h('div', { class: 'row between' }, link('Forgot password?', showForgot), link('Create an account', showSignup)));
}

function showSignup() {
  const name = h('input', { autocomplete: 'name', required: true, minlength: 2 });
  const email = h('input', { type: 'email', autocomplete: 'email', required: true });
  const pw = h('input', { type: 'password', autocomplete: 'new-password', required: true, minlength: 10 });
  const err = msgBox();
  authScreen('Create your account',
    h('form', { class: 'form', onsubmit: async (ev) => {
      ev.preventDefault(); err.textContent = ''; const btn = ev.submitter; btn.disabled = true;
      try {
        const out = await request('POST', '/api/auth/signup', { json: { name: name.value.trim(), email: email.value.trim(), password: pw.value }, quiet401: true });
        showLogin(out.message || 'Check your email to confirm your address, then sign in.');
      } catch (e) { err.textContent = errText(e); } finally { btn.disabled = false; }
    } }, field('Your name', name), field('Email', email), field('Password', pw, 'At least 10 characters.'), err, h('button', { class: 'btn primary', type: 'submit' }, 'Create account')),
    h('div', {}, link('I already have an account', () => showLogin())));
}

function showForgot() {
  const email = h('input', { type: 'email', autocomplete: 'email', required: true });
  const err = msgBox();
  authScreen('Reset your password',
    h('p', { class: 'muted' }, 'Enter your email and we will send you a link to choose a new password.'),
    h('form', { class: 'form', onsubmit: async (ev) => {
      ev.preventDefault(); err.textContent = ''; const btn = ev.submitter; btn.disabled = true;
      try { const out = await request('POST', '/api/auth/forgot', { json: { email: email.value.trim() }, quiet401: true }); showLogin(out.message); }
      catch (e) { err.textContent = errText(e); } finally { btn.disabled = false; }
    } }, field('Email', email), err, h('button', { class: 'btn primary', type: 'submit' }, 'Send reset link')),
    h('div', {}, link('Back to sign in', () => showLogin())));
}

function showReset(token) {
  const pw = h('input', { type: 'password', autocomplete: 'new-password', required: true, minlength: 10 });
  const err = msgBox();
  authScreen('Choose a new password',
    h('form', { class: 'form', onsubmit: async (ev) => {
      ev.preventDefault(); err.textContent = ''; const btn = ev.submitter; btn.disabled = true;
      try { await request('POST', '/api/auth/reset', { json: { token, password: pw.value }, quiet401: true }); showLogin('Password changed. Please sign in.'); }
      catch (e) { err.textContent = errText(e); } finally { btn.disabled = false; }
    } }, field('New password', pw, 'At least 10 characters.'), err, h('button', { class: 'btn primary', type: 'submit' }, 'Save password')));
}

async function handleVerify(token) {
  try { await request('POST', '/api/auth/verify', { json: { token }, quiet401: true }); return 'Email confirmed. Thank you.'; }
  catch (e) { return null; }
}

/* ---------- signed-in shell ---------- */
function showApp() {
  $('#auth').hidden = true; $('#app').hidden = false;
  $('#whoName').textContent = me ? me.name || me.email : '';
  updateBanner();
  if (pendingInvite) acceptInvite();
  let wanted = null;
  try { wanted = sessionStorage.getItem('va_buy'); } catch { /* ignore */ }
  if (wanted && location.hash !== '#/order') location.hash = '#/order'; else route();
}
function updateBanner() {
  const b = $('#verifyBanner');
  if (me && !me.emailVerified) {
    b.hidden = false;
    b.replaceChildren('Please confirm your email address to order, pay or send messages. Check your inbox. ', h('button', { class: 'btn small', onclick: resendVerification }, 'Send a new link'));
  } else b.hidden = true;
}
async function acceptInvite() {
  const token = pendingInvite; pendingInvite = null;
  try { sessionStorage.removeItem('va_invite'); } catch { /* ignore */ }
  try { await post('/api/portal/organisations/join', { token }); toast('You have joined the organisation.'); route(); }
  catch (e) { toast(errText(e), true); }
}

$('#logout').addEventListener('click', () => run($('#logout'), async () => { await post('/api/auth/logout'); me = null; showLogin('You are signed out.'); }));
$('#menuBtn').addEventListener('click', (e) => { const n = $('#nav'); const open = n.classList.toggle('open'); e.currentTarget.setAttribute('aria-expanded', String(open)); });

/* ---------- router ---------- */
const PAGES = {
  dashboard: (v) => dashboard(v), projects: (v) => projects(v), project: (v, a) => project(v, a), billing: (v) => billing(v), order: (v) => orderPage(v),
  forms: (v) => formsList(v), form: (v, a) => formPage(v, a), orders: (v) => ordersList(v), 'order-detail': (v, a) => orderDetail(v, a),
  handovers: (v) => handoversList(v), handover: (v, a) => handoverPage(v, a), team: (v) => teamPage(v), account: (v) => accountPage(v),
};
const NAV_OF = { project: 'projects', order: 'billing', form: 'forms', 'order-detail': 'orders', handover: 'handovers' };
window.addEventListener('hashchange', () => {
  if (/^#(verify|reset|invite)=|^#buy=/.test(location.hash)) start();   // an emailed link opened in a tab that is already open
  else if (me) route();
});
let routeSeq = 0;
function route() {
  const [name, arg] = (location.hash.replace(/^#\/?/, '') || 'dashboard').split('/');
  const r = PAGES[name] ? name : 'dashboard';
  const nav = NAV_OF[r] || r;
  document.querySelectorAll('#nav a').forEach((a) => a.classList.toggle('on', a.dataset.r === nav));
  document.querySelector('#nav a.on')?.closest('details')?.setAttribute('open', '');
  $('#nav').classList.remove('open'); $('#menuBtn').setAttribute('aria-expanded', 'false');
  const view = $('#view'); const seq = ++routeSeq;
  view.replaceChildren(h('p', { class: 'muted', role: 'status' }, 'Loading...'));
  const target = document.createElement('div');
  PAGES[r](target, arg ? decodeURIComponent(arg) : undefined).then(() => {
    if (seq !== routeSeq) return;
    view.replaceChildren(...target.childNodes); window.scrollTo(0, 0);
    if (document.activeElement === document.body) view.focus({ preventScroll: true });
  }).catch((e) => {
    if (seq !== routeSeq || (e instanceof ApiError && e.status === 401)) return;
    view.replaceChildren(h('div', { class: 'banner bad inline' }, e.status === 404 ? 'We could not find that. It may have been removed or belong to someone else.' : errText(e)), h('p', {}, h('a', { href: '#/dashboard' }, 'Back to home')));
  });
}

/* ---------- home ---------- */
async function dashboard(view) {
  const [acc, projs, forms] = await Promise.all([loadAccount(), get('/api/portal/projects'), get('/api/portal/forms').catch(() => null)]);
  const open = acc.invoices.filter((i) => i.status === 'unpaid');
  const owing = open.reduce((n, i) => n + i.amount, 0);
  const ob = forms && forms.onboarding;
  const todo = [];
  for (const i of open) todo.push({ text: 'Pay invoice ' + i.id + ' (' + money(i.amount, i.currency) + '): ' + (PAY_LABEL[i.paymentState] || 'unpaid'), href: '#/billing' });
  if (ob && ob.status !== 'completed' && ob.required > 0) todo.push({ text: 'Finish your onboarding forms (' + ob.percent + '% done)', href: '#/forms' });
  const hos = await get('/api/portal/handovers').catch(() => ({ handovers: [] }));
  for (const x of hos.handovers.filter((y) => y.needsYou)) todo.push({ text: x.title + ': ' + x.statusLabel, href: '#/handover/' + x.id });
  const first = (me && me.name || '').split(' ')[0];
  view.replaceChildren(
    h('section', { class: 'card hero' }, h('div', { class: 'eyebrow' }, 'Client portal'), h('h1', {}, first ? 'Welcome back, ' + first : 'Welcome back'), h('p', {}, todo.length ? 'You have ' + todo.length + (todo.length === 1 ? ' thing' : ' things') + ' waiting for you.' : 'Everything is up to date.')),
    section('What needs you', todo.length ? h('div', { class: 'list' }, todo.map((t) => h('div', { class: 'action' }, h('span', {}, t.text), h('a', { class: 'btn small primary', href: t.href }, 'Open')))) : empty('You are all caught up. Nothing needs your attention right now.')),
    h('div', { class: 'grid' },
      h('a', { class: 'card stat', href: '#/projects', style: 'text-decoration:none;color:inherit' }, h('b', {}, projs.projects.length), h('span', {}, 'Projects')),
      h('a', { class: 'card stat', href: '#/billing', style: 'text-decoration:none;color:inherit' }, h('b', {}, money(owing)), h('span', {}, open.length ? 'To pay (' + open.length + ' invoice' + (open.length === 1 ? '' : 's') + ')' : 'Nothing to pay')),
      h('a', { class: 'card stat', href: '#/billing', style: 'text-decoration:none;color:inherit' }, h('b', {}, (acc.subscriptions || []).filter((s) => s.status !== 'cancelled').length), h('span', {}, 'Monthly services'))),
    projs.projects.length ? section('Your projects', h('div', { class: 'list' }, projs.projects.slice(0, 4).map((p) => h('a', { class: 'item', href: '#/project/' + p.id }, h('div', {}, h('div', { class: 't' }, p.name), h('div', { class: 's' }, p.statusLabel)), h('div', { class: 'row' }, progressBar(p.progress, p.name), h('span', { class: 'small-note' }, p.progress + '%')))))) : section('Get started', h('p', { class: 'muted' }, 'Choose one of our packages, or ask for something custom.'), h('div', { class: 'row' }, h('a', { class: 'btn primary', href: '#/order' }, 'Order a package'), h('a', { class: 'btn', href: '#/orders' }, 'Custom order'))));
}

/* ---------- start ---------- */
async function start() {
  // A "Buy" button on the main site: remember the package, clear the address, and carry on to sign-in
  const buy = /^#buy=([a-z]+):([\w-]+)/i.exec(location.hash);
  if (buy) {
    try { sessionStorage.setItem('va_buy', buy[1].toLowerCase() + ':' + buy[2]); } catch { /* storage may be blocked */ }
    history.replaceState(null, '', location.pathname);
    window.__buyNotice = 'Sign in or create an account to order ' + cap(buy[1]) + ' ' + buy[2] + '.';
    if (me) { location.hash = '#/order'; return; }
  }
  // Links from emails arrive as #verify=..., #reset=... or #invite=...
  const m = /^#(verify|reset|invite)=([\w-]+)/.exec(location.hash);
  if (m) {
    history.replaceState(null, '', location.pathname);   // take the one-time token out of the address bar and history
    if (m[1] === 'reset') return showReset(m[2]);
    if (m[1] === 'invite') { pendingInvite = m[2]; try { sessionStorage.setItem('va_invite', m[2]); } catch { /* ignore */ } }
    if (m[1] === 'verify') { const ok = await handleVerify(m[2]); window.__verifyNotice = ok || 'That confirmation link is not valid any more. Sign in and ask for a new one.'; }
  }
  try {
    me = (await request('GET', '/api/auth/me', { quiet401: true })).user;
    if (me.team) { me = null; return showLogin(); }
    window.__me = me; showApp();
    if (window.__verifyNotice) toast(window.__verifyNotice);
  } catch (e) { showLogin(window.__verifyNotice || window.__buyNotice); }
  window.__verifyNotice = null; window.__buyNotice = null;
}
start();
