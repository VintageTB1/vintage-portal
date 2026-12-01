'use strict';
/* Handover: review the finished work, approve or ask for changes, receive the delivered package, record acceptance. */

const FEEDBACK_KINDS = {
  awaiting_client_review: [['revision', 'Ask for changes'], ['question', 'Ask a question']],
  revisions_required: [['feedback', 'Add more detail'], ['question', 'Ask a question']],
  awaiting_client_acceptance: [['missing', 'Something is missing'], ['issue', 'Report a problem'], ['question', 'Ask a question']],
  handover_completed: [['missing', 'Something is missing'], ['issue', 'Report a problem'], ['question', 'Ask a question']],
};

function stageBar(pr) {
  const n = pr.stages || 0;
  return h('div', { class: 'row' }, progressBar(n ? Math.round((pr.stage / n) * 100) : 0, 'Handover stage'), h('span', { class: 'small-note' }, 'Stage ' + pr.stage + ' of ' + n));
}

async function handoversList(view) {
  const out = await get('/api/portal/handovers');
  view.replaceChildren(h('h1', {}, 'Handover'),
    h('p', { class: 'muted' }, 'When your project is ready, you review it here, approve it, and receive your final package with everything you need.'),
    out.handovers.length ? h('div', { class: 'list' }, out.handovers.map((x) => h('a', { class: 'item', href: '#/handover/' + x.id },
      h('div', {}, h('div', { class: 't' }, x.title), h('div', { class: 's' }, x.id + ' · ' + x.serviceLabel + ' · updated ' + day(x.updatedAt))),
      h('div', { class: 'row' }, x.needsYou ? pill('due', 'Needs you') : null, pill(x.status, x.statusLabel)))))
      : section('', empty('Nothing to review yet. We will email you when your work is ready.')));
}

async function handoverPage(view, id) {
  const x = await get('/api/portal/handovers/' + encodeURIComponent(id));
  const reload = () => route();
  const kids = [back('#/handovers', 'All handovers'), h('div', { class: 'row between' }, h('h1', {}, x.title), pill(x.status, x.statusLabel)),
    section('Where things are', stageBar(x.progress), h('div', { class: 'two' }, kv('Service', x.serviceLabel), kv('Reference', x.id), x.deliveredAt ? kv('Delivered', day(x.deliveredAt)) : null, x.handoverMethod ? kv('How it was handed over', x.handoverMethod) : null),
      x.previewUrl ? h('p', {}, 'Preview your work: ', h('a', { href: x.previewUrl, target: '_blank', rel: 'noopener noreferrer' }, x.previewUrl)) : null)];

  if (x.status === 'awaiting_payment_verification') kids.push(h('div', { class: 'banner info inline' }, 'You approved the work. We are checking the final payment, then we prepare your package. Please make sure any balance invoice is paid.', ' ', h('a', { href: '#/billing' }, 'Go to billing')));
  if (x.status === 'preparing_handover') kids.push(h('div', { class: 'banner info inline' }, 'Payment confirmed. We are preparing your handover package.'));

  if (x.canReview) kids.push(reviewSection(x, reload));
  if (x.released) kids.push(deliverySection(x));
  if (x.canAccept) kids.push(acceptSection(x, reload));
  if (x.acceptance) kids.push(section('Acceptance', h('p', {}, 'Accepted by ' + x.acceptance.signedName + ' on ' + when(x.acceptance.signedAt) + '.'),
    h('button', { class: 'btn small', type: 'button', onclick: (e) => run(e.currentTarget, () => download('/api/portal/handovers/' + x.id + '/acceptance', 'acceptance-' + x.id + '.html')) }, 'Download your acceptance record')));

  kids.push(feedbackSection(x, reload));
  if (x.history && x.history.length) kids.push(section('History', h('div', { class: 'timeline' }, x.history.slice(0, 40).map((e) => h('div', {}, h('time', {}, when(e.at)), h('span', {}, cap(e.action || e.what || '') + (e.note || e.detail ? ' – ' + (e.note || e.detail) : '')))))));
  view.replaceChildren(...kids);
}

function reviewSection(x, reload) {
  const name = h('input', { type: 'text', autocomplete: 'name', maxlength: 120, placeholder: 'Type your full name' });
  return section('Review your work',
    h('p', { class: 'muted' }, 'Look through the work (use the preview link above). If you are happy, approve it. If you want changes, use "Ask for changes" below first; you can approve once there are no open requests.'),
    h('form', { class: 'form', onsubmit: (ev) => {
      ev.preventDefault();
      run(ev.submitter, async () => { await post('/api/portal/handovers/' + x.id + '/approve', { signedName: name.value.trim() }); toast('Approved. Thank you.'); reload(); });
    } }, field('Your full name (this confirms you approve the work)', name), h('div', {}, h('button', { class: 'btn primary', type: 'submit' }, 'Approve the work'))));
}

function deliverySection(x) {
  const rows = x.deliverables.map((d) => h('div', { class: 'item' },
    h('div', {}, h('div', { class: 't' }, d.title), h('div', { class: 's' }, cap(d.category || d.kind) + (d.size ? ' · ' + size(d.size) : '')), d.body ? h('div', { class: 'note-box' }, d.body) : null),
    d.kind === 'file' ? h('button', { class: 'btn small', type: 'button', onclick: (e) => run(e.currentTarget, () => download('/api/portal/handovers/' + x.id + '/files/' + d.id, d.filename || d.title)) }, 'Download')
      : d.url ? h('a', { class: 'btn small', href: d.url, target: '_blank', rel: 'noopener noreferrer' }, 'Open') : null));
  return section('Your handover package', x.instructions ? h('div', { class: 'note-box' }, x.instructions) : null, rows.length ? h('div', { class: 'list' }, rows) : empty('The package is being filled in.'),
    x.supportNote ? h('p', { class: 'small-note' }, 'Support: ' + x.supportNote) : null);
}

function acceptSection(x, reload) {
  const name = h('input', { type: 'text', autocomplete: 'name', maxlength: 120, placeholder: 'Type your full name' });
  const comments = h('textarea', { maxlength: 2000, placeholder: 'Comments (optional)', 'aria-label': 'Comments' });
  const ticks = x.statements.map(() => false);
  return section('Accept the handover',
    h('p', { class: 'muted' }, 'Check that you have everything above, then accept. You can still report a problem afterwards.'),
    h('form', { class: 'form', onsubmit: (ev) => {
      ev.preventDefault();
      if (!ticks.every(Boolean)) return toast('Please tick each statement to accept.', true);
      run(ev.submitter, async () => { await post('/api/portal/handovers/' + x.id + '/accept', { signedName: name.value.trim(), comments: comments.value.trim(), confirmations: ticks }); toast('Handover accepted. Thank you.'); reload(); });
    } }, ...x.statements.map((s, i) => h('label', { class: 'opt', style: 'display:flex;gap:8px;color:var(--text);font-size:14px' }, h('input', { type: 'checkbox', onchange: (e) => { ticks[i] = e.target.checked; } }), s)),
      field('Your full name (this is your signature)', name), comments, h('div', {}, h('button', { class: 'btn primary', type: 'submit' }, 'Accept handover'))));
}

function feedbackSection(x, reload) {
  const kinds = FEEDBACK_KINDS[x.status] || (x.canReport ? FEEDBACK_KINDS.handover_completed : [['question', 'Ask a question']]);
  const kind = h('select', { 'aria-label': 'What is this about?' }, kinds.map(([v, l]) => h('option', { value: v }, l)));
  const body = h('textarea', { maxlength: 3000, required: true, placeholder: 'Write here', 'aria-label': 'Message' });
  const items = x.feedback.map((f) => h('div', { class: 'msg ' + (f.author === 'client' ? 'client' : 'team') },
    h('div', { class: 'by' }, (f.author === 'client' ? 'You' : 'Vintage team') + ' · ' + cap(f.kind) + ' · ' + when(f.createdAt) + ' · ' + cap(f.status)), f.body, f.resolution ? h('div', { class: 'small-note' }, 'Our reply: ' + f.resolution) : null));
  return section('Feedback and questions', items.length ? h('div', { class: 'thread' }, items) : empty('Nothing yet.'),
    h('form', { class: 'form', onsubmit: (ev) => {
      ev.preventDefault();
      run(ev.submitter, async () => { await post('/api/portal/handovers/' + x.id + '/feedback', { kind: kind.value, body: body.value.trim() }); toast('Sent.'); reload(); });
    } }, kind, body, h('div', {}, h('button', { class: 'btn', type: 'submit' }, 'Send'))));
}
