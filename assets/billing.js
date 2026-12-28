'use strict';
/* Billing: invoices, paying by bank transfer, proof of payment, services, ordering a package. */

/** Shared with the dashboard so the home page and billing page agree. */
async function loadAccount() { return get('/api/portal/me'); }

function docButtons(inv) {
  return h('span', { class: 'row' },
    h('button', { class: 'btn small', type: 'button', onclick: (e) => run(e.currentTarget, () => openPdf('/api/portal/invoices/' + inv.id + '/pdf', inv.id + '.pdf')) }, 'PDF'),
    h('button', { class: 'btn small', type: 'button', onclick: (e) => run(e.currentTarget, () => download('/api/portal/invoices/' + inv.id + '/document', inv.id + '.html')) }, 'Printable page'));
}

/** The whole "pay this invoice" flow, drawn inside the container it is given. */
async function payPanel(box, inv, me, reload) {
  box.className = 'stack';
  box.replaceChildren(h('p', { class: 'muted' }, 'Loading bank details...'));
  let info;
  try { info = await post('/api/portal/invoices/' + inv.id + '/checkout'); }
  catch (e) { box.replaceChildren(h('div', { class: 'banner bad inline' }, errText(e), ' ', e.code === 'email_not_verified' ? h('button', { class: 'btn small', onclick: resendVerification }, 'Send a new link') : null)); return; }

  const kids = [];
  const b = info.bank || {};
  const line = (k, v) => v ? h('div', { class: 'kv' }, h('span', { class: 'muted' }, k), h('span', { class: 'row' }, v, copyable(v, k))) : null;
  if (!info.ready) {
    kids.push(h('div', { class: 'banner inline' }, 'Our bank details are not published yet. We will email them to you. Please do not send money until you have them.'));
  } else {
    kids.push(h('div', { class: 'bank' },
      h('h3', {}, 'Pay by bank transfer'),
      h('p', { class: 'small-note' }, 'Send exactly ' + money(info.amount, info.currency) + ' from your bank, and put the reference below on the transfer so we can match it.'),
      line('Amount', money(info.amount, info.currency)),
      h('div', { class: 'kv' }, h('span', { class: 'muted' }, 'Reference'), h('span', { class: 'row' }, h('span', { class: 'ref' }, info.reference), copyable(info.reference, 'Reference'))),
      line('Bank', b.bankName), line('Account name', b.accountName), line('Account number', b.accountNumber), line('SWIFT / BIC', b.swift), line('Branch', b.branch),
      b.note ? h('p', { class: 'small-note' }, b.note) : null));
  }

  // 1. say you have sent it
  const ref = h('input', { name: 'reference', maxlength: 80, placeholder: 'Your bank’s reference or transaction number (optional)' });
  const note = h('textarea', { name: 'note', maxlength: 300, placeholder: 'Anything we should know (optional)' });
  const sent = h('form', { class: 'form', onsubmit: (ev) => {
    ev.preventDefault();
    run(ev.submitter, async () => {
      await post('/api/portal/invoices/' + inv.id + '/transfer-sent', { reference: ref.value.trim(), note: note.value.trim() });
      toast('Thank you. We will check our bank account and confirm.');
      reload();
    });
  } }, h('h3', {}, '1. Tell us you have sent it'), field('Bank reference', ref), field('Note', note),
    h('button', { class: 'btn primary', type: 'submit' }, 'I have sent the transfer'));

  // 2. upload proof
  const file = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp' });
  const amt = h('input', { type: 'number', step: '0.01', min: '0', placeholder: 'Amount you sent (optional)' });
  const proofs = h('div', { class: 'stack tight' });
  const showProofs = async () => {
    try {
      const out = await get('/api/portal/invoices/' + inv.id + '/proofs', { quiet401: false });
      proofs.replaceChildren(...out.proofs.map((p) => h('div', { class: 'row' }, pill(p.status), h('span', {}, p.name + ' (' + size(p.size) + ', ' + when(p.submittedAt) + ')'), p.note ? h('span', { class: 'muted' }, 'Note: ' + p.note) : null)));
    } catch { /* shared invoices have no proofs of your own */ }
  };
  const up = h('form', { class: 'form', onsubmit: (ev) => {
    ev.preventDefault();
    const f = file.files[0]; const bad = checkFile(f, IMG);
    if (bad) return toast(bad, true);
    run(ev.submitter, async () => {
      const q = '?name=' + encodeURIComponent(f.name) + (amt.value ? '&amount=' + encodeURIComponent(amt.value) : '');
      await request('POST', '/api/portal/invoices/' + inv.id + '/proof' + q, { file: f });
      file.value = ''; amt.value = '';
      toast('Proof received. Your invoice stays unpaid until we see the money.');
      reload();
    });
  } }, h('h3', {}, '2. Add a photo of your receipt'), h('p', { class: 'small-note' }, 'A screenshot or photo of the transfer confirmation (JPG, PNG or WebP, 5 MB at most). It speeds up checking, but it does not mark the invoice as paid.'),
    field('Receipt image', file), field('Amount', amt), h('button', { class: 'btn', type: 'submit' }, 'Upload proof'), proofs);
  showProofs();

  box.replaceChildren(...kids, h('div', { class: 'two' }, sent, up));
}

async function resendVerification(ev) {
  await run(ev && ev.currentTarget, async () => { await post('/api/auth/resend-verification'); toast('A new confirmation link is on its way.'); });
}

function invoiceCard(inv, me, canPay, reload) {
  const box = h('div');
  const state = inv.paymentState || inv.status;
  const owing = inv.status === 'unpaid';
  const own = inv.client === me.id;
  const card = h('div', { class: 'card stack' },
    h('div', { class: 'row between' },
      h('div', {}, h('div', { class: 't' }, inv.desc), h('div', { class: 's small-note' }, inv.id + (inv.due ? ' · due ' + day(inv.due) : '') + (inv.project ? ' · ' + (inv.project.role === 'deposit' ? 'deposit' : 'final balance') + ' of ' + money(inv.project.total, inv.currency) + ', ' + money(inv.project.remaining, inv.currency) + ' still to pay in total' : '') + (own ? '' : ' · shared by your organisation'))),
      h('div', { class: 'row' }, h('b', {}, money(inv.amount, inv.currency)), pill(owing ? 'unpaid' : inv.status, owing ? PAY_LABEL[state] || 'Unpaid' : null))),
    owing && state !== 'unpaid' ? h('p', { class: 'small-note' }, state === 'rejected' ? 'We could not accept your last proof. Please upload a clearer one or contact us.' : 'We have your payment notice and will confirm as soon as the money reaches our bank.') : null,
    h('div', { class: 'row' },
      owing && canPay ? h('button', { class: 'btn primary', type: 'button', onclick: (e) => { e.currentTarget.hidden = true; payPanel(box, inv, me, reload); } }, state === 'unpaid' ? 'Pay by bank transfer' : 'Payment details and proof') : null,
      owing && !canPay ? h('span', { class: 'small-note' }, 'Only an administrator of your organisation can pay this.') : null,
      docButtons(inv)),
    box);
  return card;
}

async function billing(view) {
  const [acc, orgs, rf, us] = await Promise.all([loadAccount(), get('/api/portal/organisation').catch(() => ({ organisations: [] })), get('/api/portal/refunds').catch(() => ({ refunds: [] })), get('/api/portal/usage').catch(() => ({ chatbots: [] }))]);
  const refunds = rf.refunds || [];
  const openRefund = (id) => refunds.some((r) => r.invoice === id && ['requested', 'under_review', 'approved'].includes(r.status));
  const me = acc.user;
  const isAdmin = (orgs.organisations || []).some((o) => o.yourRole === 'admin');
  const reload = () => route();
  const canPay = (inv) => inv.client === me.id || isAdmin;
  const open = acc.invoices.filter((i) => i.status === 'unpaid');
  const rest = acc.invoices.filter((i) => i.status !== 'unpaid');
  const kids = [h('div', { class: 'row between' }, h('h1', {}, 'Billing'), h('a', { class: 'btn', href: '#/order' }, 'Order a package'))];

  kids.push(h('p', { class: 'muted' }, 'Payments are by bank transfer. Your invoice is only marked paid once we have confirmed the money in our bank account.'));

  kids.push(section('To pay', ...(open.length ? open.map((i) => invoiceCard(i, me, canPay(i), reload)) : [empty('You have nothing to pay right now.')])));

  const subs = acc.subscriptions || [];
  kids.push(section('Monthly services', ...(subs.length ? subs.map((s) => subRow(s, me, reload)) : [empty('You have no monthly services.')])));

  if ((us.chatbots || []).length) kids.push(usageSection(us));

  kids.push(section('Invoice history', rest.length ? h('div', { class: 'tablewrap' }, h('table', {},
    h('thead', {}, h('tr', {}, ['Invoice', 'Description', 'Amount', 'Status', 'Paid', ''].map((t) => h('th', {}, t)))),
    h('tbody', {}, rest.map((i) => h('tr', {}, h('td', {}, i.id), h('td', {}, i.desc), h('td', {}, money(i.amount, i.currency)), h('td', {}, pill(i.status)), h('td', {}, day(i.paidAt)), h('td', {}, docButtons(i), i.status === 'paid' && canPay(i) && !openRefund(i.id) ? refundControl(i, reload) : null)))))) : empty('Nothing here yet.')));

  if (refunds.length) kids.push(section('Refund requests', h('p', { class: 'small-note' }, 'Approved refunds are paid by bank transfer within 1 to 2 working days of approval. We email you at each step.'), ...refunds.map((r) => refundRow(r, reload))));

  view.replaceChildren(...kids);
}

function subRow(s, me, reload) {
  const isMarketing = /^Marketing /.test(s.plan);
  const own = s.client === me.id;
  const plans = ['Essential', 'Growth', 'Scale'];
  const sel = h('select', { 'aria-label': 'Change plan' }, plans.map((p) => h('option', { value: p, selected: s.plan === 'Marketing ' + p }, p)));
  return h('div', { class: 'item' },
    h('div', {}, h('div', { class: 't' }, s.plan), h('div', { class: 's' }, money(s.amount) + ' per month' + (s.next && s.status !== 'cancelled' ? ' · next invoice ' + day(s.next) : ''))),
    h('div', { class: 'row' }, pill(s.status),
      own && isMarketing && s.status !== 'cancelled' ? [sel, h('button', { class: 'btn small', type: 'button', onclick: (e) => run(e.currentTarget, async () => { await patch('/api/portal/subscriptions/' + s.id, { plan: sel.value }); toast('Plan changed.'); reload(); }) }, 'Change')] : null,
      own && s.status !== 'cancelled' ? confirmButton('Cancel service', async () => { await post('/api/portal/subscriptions/' + s.id + '/cancel'); toast('Service cancelled. No further invoices will be issued.'); reload(); }, 'danger') : null));
}

/* ---------- order a package ---------- */
async function orderPage(view) {
  const p = await get('/api/pricing');
  let cat = p.categories[0].key;
  let wanted = null;                       // a package picked on the main site, for example "ai:Growth"
  try { const w = sessionStorage.getItem('va_buy'); sessionStorage.removeItem('va_buy'); if (w) { const [wc, wp] = w.split(':'); const c = p.categories.find((x) => x.key === wc); if (c && c.plans.some((x) => x.name === wp)) { cat = wc; wanted = wp; } } } catch { /* ignore */ }
  const wrap = h('div', { class: 'stack' });
  const draw = () => {
    const c = p.categories.find((x) => x.key === cat);
    wrap.replaceChildren(
      h('div', { class: 'tabs', role: 'tablist' }, p.categories.map((x) => h('button', { role: 'tab', class: x.key === cat ? 'on' : '', 'aria-selected': x.key === cat, onclick: () => { cat = x.key; draw(); } }, x.label))),
      h('p', { class: 'muted' }, c.note),
      wanted && c.key === cat ? h('div', { class: 'banner info inline' }, 'You chose ' + c.label + ' ' + wanted + '. Pick how you would like to pay for it below.') : null,
      h('div', { class: 'grid' }, c.plans.map((pl) => planCard(c, pl, p.currency, wanted === pl.name && c.key === cat))));
  };
  draw();
  view.replaceChildren(back('#/billing', 'Billing'), h('h1', {}, 'Order a package'),
    h('p', { class: 'muted' }, 'Choose a package and we will create your invoice. One-time packages start with a deposit, and the balance is invoiced when the work is finished. By ordering you accept our ', h('a', { href: 'https://vintageadvertising.online/terms-and-conditions/', target: '_blank', rel: 'noopener' }, 'terms'), '. Need something different? Ask for a ', h('a', { href: '#/orders' }, 'custom order'), '.'), wrap);
}

function planCard(c, pl, cur, chosen) {
  const order = (billing, btn) => run(btn, async () => {
    const out = await post('/api/portal/orders', { category: c.key, plan: pl.name, billing });
    toast('Order created. Your invoice is ready to pay.');
    location.hash = '#/billing';
    return out;
  });
  return h('div', { class: 'card stack' + (chosen ? ' chosen' : ''), id: chosen ? 'chosen-plan' : null },
    h('h3', {}, pl.name, pl.popular ? h('span', { class: 'pill', style: 'margin-left:8px' }, 'Popular') : null),
    h('p', { class: 'muted' }, pl.desc),
    h('ul', { class: 'small-note', style: 'padding-left:18px;margin:0' }, pl.features.map((f) => h('li', {}, f))),
    pl.once != null ? h('button', { class: 'btn primary', type: 'button', onclick: (e) => order('once', e.currentTarget) }, 'Order once, ' + money(pl.once, cur)) : null,
    pl.month != null ? h('button', { class: 'btn', type: 'button', onclick: (e) => order('month', e.currentTarget) }, (pl.once != null ? 'Add monthly care, ' : 'Start monthly, ') + money(pl.month, cur) + '/month') : null);
}

/* ---------- refunds ---------- */
const REFUND_LABEL = { requested: 'Request received', under_review: 'Being reviewed', approved: 'Approved, payment on its way', paid: 'Refund sent', rejected: 'Not approved', withdrawn: 'Withdrawn' };
const REFUND_TONE = { requested: 'info', under_review: 'info', approved: 'ok', paid: 'ok', rejected: 'bad', withdrawn: 'off' };

/** "Ask for a refund" on a paid invoice: a short form, nothing is sent until the client presses the button. */
function refundControl(inv, reload) {
  const wrap = h('span', { class: 'stack tight' });
  const start = () => {
    const why = h('textarea', { maxlength: 1000, required: true, placeholder: 'Tell us why you are asking for a refund' });
    wrap.replaceChildren(h('form', { class: 'form', onsubmit: (ev) => {
      ev.preventDefault();
      if (why.value.trim().length < 5) return toast('Please tell us why, in a few words.', true);
      run(ev.submitter, async () => { await post('/api/portal/invoices/' + inv.id + '/refund-request', { reason: why.value.trim() }); toast('Request sent. We will review it and email you.'); reload(); });
    } },
      h('p', { class: 'small-note' }, 'How much comes back depends on how far the work has got. Before work starts, we refund your deposit less a 20% hold-back. Read the ', h('a', { href: 'https://vintageadvertising.online/refund-policy/', target: '_blank', rel: 'noopener' }, 'refund policy'), '. Monthly plan fees for a month already paid are not refunded.'),
      field('Reason', why), h('div', { class: 'row' }, h('button', { class: 'btn primary small', type: 'submit' }, 'Send request'), h('button', { class: 'btn small', type: 'button', onclick: reset }, 'Cancel'))));
  };
  const reset = () => wrap.replaceChildren(h('button', { class: 'btn small', type: 'button', onclick: start }, 'Ask for a refund'));
  reset();
  return wrap;
}

function refundRow(r, reload) {
  const money$ = (c) => money(c / 100, r.currency);
  const detail = r.status === 'approved' ? 'Approved for ' + money$(r.approvedCents) + (r.dueBy ? '. We will send it by ' + day(r.dueBy) + '.' : '.')
    : r.status === 'paid' ? money$(r.approvedCents) + ' sent on ' + day(r.sentAt) + '.' : r.status === 'rejected' ? 'We were not able to approve this.' : '';
  return h('div', { class: 'item' },
    h('div', {}, h('div', { class: 't' }, r.invoice + ' · ' + r.description), h('div', { class: 's' }, 'Asked ' + day(r.requestedAt) + ' · ' + money$(r.invoiceCents) + ' paid'),
      detail ? h('div', { class: 's' }, detail) : null, r.decisionNote ? h('div', { class: 's small-note' }, 'Note from us: ' + r.decisionNote) : null),
    h('div', { class: 'row' }, h('span', { class: 'pill ' + (REFUND_TONE[r.status] || '') }, REFUND_LABEL[r.status] || cap(r.status)),
      ['requested', 'under_review'].includes(r.status) ? confirmButton('Withdraw', async () => { await post('/api/portal/refunds/' + r.id + '/withdraw'); toast('Request withdrawn.'); reload(); }) : null));
}

function usageSection(us) {
  const monthName = (p) => new Date(p + '-01T00:00:00Z').toLocaleString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return section('Chatbot conversations',
    h('p', { class: 'small-note' }, `Your care plan includes a number of conversations each month. A conversation is one visitor chat session, however many messages it has. Extra conversations are billed at ${money(us.blockCents / 100, 'USD')} per ${us.block}, after the month has finished.`),
    ...us.chatbots.map((c) => h('div', { class: 'stack' }, h('strong', {}, c.plan), h('p', { class: 'small-note' }, `${c.included.toLocaleString()} conversations included each month`),
      c.months.length ? h('div', { class: 'tablewrap' }, h('table', {},
        h('thead', {}, h('tr', {}, ['Month', 'Conversations', 'Extra', 'Extra cost', 'Invoice'].map((t) => h('th', {}, t)))),
        h('tbody', {}, c.months.map((m) => h('tr', {}, h('td', {}, monthName(m.period)), h('td', {}, String(m.conversations)), h('td', {}, String(m.extra || 0)), h('td', {}, m.overageCents ? money(m.overageCents / 100, 'USD') : '-'), h('td', {}, m.invoice || (m.overageCents ? 'Not yet invoiced' : '-'))))))) : empty('No counts recorded yet.'))));
}
