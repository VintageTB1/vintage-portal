'use strict';
/* Custom orders: request, quote (accept or decline), deposit and balance, messages, revisions, files, cancel. */

const ORDER_STAGE = { requested: 'Request received', quoted: 'Quote ready for you', deposit_pending: 'Waiting for your deposit', in_progress: 'In progress', balance_pending: 'Final balance due', completed: 'Completed', cancelled: 'Cancelled', declined: 'Declined' };
const orderPill = (o) => pill(o.stage === 'in_progress' || o.stage === 'quoted' ? (o.stage === 'quoted' ? 'due' : 'active') : o.stage, ORDER_STAGE[o.stage] || cap(o.stage));

async function ordersList(view) {
  const out = await get('/api/portal/custom-orders');
  const title = h('input', { maxlength: 120, required: true, minlength: 3 });
  const service = h('select', {}, out.services.map((s) => h('option', { value: s }, s)));
  const desc = h('textarea', { maxlength: 4000, required: true, minlength: 20, placeholder: 'What do you need? The more detail, the better the quote.' });
  const budget = h('input', { maxlength: 80, placeholder: 'Optional' });
  const deadline = h('input', { maxlength: 80, placeholder: 'Optional, for example "end of January"' });
  view.replaceChildren(h('h1', {}, 'Custom orders'),
    h('p', { class: 'muted' }, 'Need something that is not in our packages? Describe it and we will send an itemised quote. If you accept, you pay a ' + out.depositPercent + '% deposit to start, and the balance before the final files are released.'),
    section('Your requests', out.orders.length ? h('div', { class: 'list' }, out.orders.map((o) => h('a', { class: 'item', href: '#/order-detail/' + o.id },
      h('div', {}, h('div', { class: 't' }, o.title), h('div', { class: 's' }, o.id + ' · ' + o.service + ' · ' + day(o.createdAt) + (o.total != null ? ' · ' + money(o.total) + ' total' : ''))),
      h('div', { class: 'row' }, o.cancelRequested ? pill('due', 'Cancellation requested') : null, orderPill(o))))) : empty('No custom requests yet.')),
    section('New request', h('form', { class: 'form', onsubmit: (ev) => {
      ev.preventDefault();
      run(ev.submitter, async () => { const r = await post('/api/portal/custom-orders', { title: title.value.trim(), service: service.value, description: desc.value.trim(), budget: budget.value.trim(), deadline: deadline.value.trim() }); toast('Request sent. We will reply with a quote.'); location.hash = '#/order-detail/' + r.order.id; });
    } }, field('Title', title), h('div', { class: 'two' }, field('Type of work', service), field('Budget', budget)), field('Deadline', deadline), field('Description', desc), h('div', {}, h('button', { class: 'btn primary', type: 'submit' }, 'Send request')))));
}

async function orderDetail(view, id) {
  const out = await get('/api/portal/custom-orders/' + encodeURIComponent(id));
  const o = out.order, q = o.quote;
  const reload = () => route();
  const kids = [back('#/orders', 'All custom orders'), h('div', { class: 'row between' }, h('h1', {}, o.title), orderPill(o))];
  kids.push(section('Request', h('div', { class: 'two' }, kv('Reference', o.id), kv('Type', o.service), kv('Budget', o.budget || 'Not given'), kv('Deadline', o.deadline || 'Not given')), h('div', { class: 'note-box' }, o.description)));

  if (q) {
    const rows = q.items.map((i) => h('tr', {}, h('td', {}, i.label), h('td', {}, money(i.amount))));
    const decisions = o.status === 'quoted' ? (q.expired
      ? h('div', { class: 'banner inline' }, 'This quote has expired. Message us and we will refresh it.')
      : h('div', { class: 'row' },
        h('button', { class: 'btn primary', type: 'button', onclick: (e) => run(e.currentTarget, async () => { await post('/api/portal/custom-orders/' + o.id + '/accept'); toast('Quote accepted. Pay your deposit to start.'); location.hash = '#/billing'; }) }, 'Accept quote and get deposit invoice'),
        confirmButton('Decline quote', async () => { await post('/api/portal/custom-orders/' + o.id + '/decline'); toast('Quote declined.'); reload(); }, 'danger'))) : null;
    kids.push(section('Quote',
      h('div', { class: 'tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Item'), h('th', {}, 'Price'))), h('tbody', {}, rows,
        h('tr', {}, h('td', {}, h('b', {}, 'Total')), h('td', {}, h('b', {}, money(q.total)))),
        h('tr', {}, h('td', {}, 'Deposit (' + q.depositPercent + '%)'), h('td', {}, money(q.deposit))),
        h('tr', {}, h('td', {}, 'Balance on delivery'), h('td', {}, money(q.balance)))))),
      q.note ? h('div', { class: 'note-box' }, q.note) : null,
      h('div', { class: 'small-note' }, (q.timelineDays ? 'Estimated time: ' + q.timelineDays + ' days. ' : '') + (q.expiresAt ? 'Quote valid until ' + day(q.expiresAt) + '. ' : '') + 'Revisions included: ' + o.revisions.included + (o.revisions.extra ? ' (' + o.revisions.extra + ' extra used, charged as agreed in the quote)' : '') + '.'),
      decisions));
  } else if (o.status === 'requested') kids.push(section('', h('p', { class: 'muted' }, 'We are preparing your quote. You will get an email when it is ready.')));

  // payments
  const pay = [];
  const addInv = (inv, label) => inv && pay.push(h('div', { class: 'item' }, h('div', {}, h('div', { class: 't' }, label), h('div', { class: 's' }, inv.id + (inv.due ? ' · due ' + day(inv.due) : ''))), h('div', { class: 'row' }, h('b', {}, money(inv.amount, inv.currency)), pill(inv.status), inv.status === 'unpaid' ? h('a', { class: 'btn small primary', href: '#/billing' }, 'Pay') : null)));
  addInv(out.depositInvoice, 'Deposit invoice'); addInv(out.balanceInvoice, 'Balance invoice');
  if (pay.length) kids.push(section('Payments', ...pay, h('div', { class: 'two' }, kv('Paid so far', money(o.payment.paid)), kv('Still to pay', money(o.payment.remaining))),
    o.status === 'delivered' && !o.deliveryReleased ? h('div', { class: 'banner inline' }, 'Your final files are released as soon as the balance is paid and confirmed.') : null));

  if (o.status === 'delivered') {
    kids.push(section('Delivery', o.deliveryReleased ? [o.deliveryNote ? h('div', { class: 'note-box' }, o.deliveryNote) : null, o.deliveryFileCount ? null : empty('No files were attached to this delivery.')] : empty(o.deliveryFileCount + ' final file(s) are waiting for you.')));
  }

  kids.push(orderFiles(o, reload), orderThread(o, reload));

  if (['requested', 'quoted', 'accepted'].includes(o.status) && !o.cancelRequestedAt) {
    const why = h('textarea', { maxlength: 500, placeholder: 'Reason (optional)' });
    const paidDeposit = o.payment.depositStatus === 'paid';
    kids.push(section('Cancel this order',
      h('p', { class: 'muted' }, paidDeposit ? 'Your deposit is partly refundable. If work has not started, ' + o.refundPolicyPercent + '% of the deposit is refunded. If work has started, we settle the amount with you.' : 'You have not paid a deposit, so cancelling costs nothing.'),
      why, h('div', {}, confirmButton('Cancel order', async () => { const r = await post('/api/portal/custom-orders/' + o.id + '/cancel', { reason: why.value.trim() }); toast(r.cancelled ? 'Order cancelled.' : 'Cancellation requested. We will confirm the refund by email.'); reload(); }, 'danger'))));
  }
  if (o.cancelRequestedAt && o.status !== 'cancelled') kids.push(h('div', { class: 'banner inline' }, 'You asked to cancel on ' + day(o.cancelRequestedAt) + '. We will confirm the refund by email.'));
  if (o.status === 'cancelled' && o.refund) kids.push(h('div', { class: 'banner good inline' }, 'Refund agreed: ' + money(o.refund)));
  view.replaceChildren(...kids);
}

function orderFiles(o, reload) {
  const file = h('input', { type: 'file', 'aria-label': 'File to attach' });
  const rows = o.files.map((f) => h('div', { class: 'item' }, h('div', {}, h('div', { class: 't' }, f.name), h('div', { class: 's' }, (f.kind === 'delivery' ? 'Final delivery' : 'Brief') + ' · ' + size(f.size))),
    h('button', { class: 'btn small', type: 'button', onclick: (e) => run(e.currentTarget, () => download('/api/portal/custom-orders/' + o.id + '/files/' + f.id, f.name)) }, 'Download')));
  const canUpload = ['requested', 'quoted', 'accepted'].includes(o.status);
  return section('Files', rows.length ? h('div', { class: 'list' }, rows) : empty('No files yet.'),
    canUpload ? h('form', { class: 'form', onsubmit: (ev) => {
      ev.preventDefault();
      const f = file.files[0]; const bad = checkFile(f); if (bad) return toast(bad, true);
      run(ev.submitter, async () => { await request('POST', '/api/portal/custom-orders/' + o.id + '/files?name=' + encodeURIComponent(f.name), { file: f }); toast('File attached.'); reload(); });
    } }, h('label', {}, 'Attach a brief, example or reference', file, h('span', { class: 'small-note' }, '5 MB at most.')), h('div', {}, h('button', { class: 'btn', type: 'submit' }, 'Attach'))) : null);
}

function orderThread(o, reload) {
  const body = h('textarea', { maxlength: 2000, required: true, placeholder: 'Write to us about this order', 'aria-label': 'Message' });
  const canRevise = ['in_progress', 'balance_pending'].includes(o.stage);
  const kind = h('select', { 'aria-label': 'Type of message' }, h('option', { value: 'message' }, 'Message'), canRevise ? h('option', { value: 'revision' }, 'Revision request (uses one of your ' + o.revisions.included + ' included)') : null);
  const thread = h('div', { class: 'thread', tabindex: 0, 'aria-label': 'Messages' }, o.messages.length ? o.messages.map((m) => h('div', { class: 'msg ' + (m.from === 'client' ? 'client' : 'team') }, h('div', { class: 'by' }, (m.from === 'client' ? 'You' : m.name || 'Vintage team') + (m.kind === 'revision' ? ' · revision request' : '') + ' · ' + when(m.at)), m.body)) : [empty('No messages yet.')]);
  setTimeout(() => { thread.scrollTop = thread.scrollHeight; });
  const open = !['cancelled', 'declined'].includes(o.status);
  return section('Messages' + (o.revisions.included ? ' and revisions' : ''), h('p', { class: 'small-note' }, 'Revision rounds used: ' + o.revisions.used + ' of ' + o.revisions.included), thread,
    open ? h('form', { class: 'form', onsubmit: (ev) => { ev.preventDefault(); run(ev.submitter, async () => { await post('/api/portal/custom-orders/' + o.id + '/messages', { body: body.value.trim(), kind: kind.value }); toast('Sent.'); reload(); }); } },
      kind, body, h('div', {}, h('button', { class: 'btn primary', type: 'submit' }, 'Send'))) : null);
}
