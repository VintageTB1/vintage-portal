'use strict';
/* Projects: list, one project (progress, milestones, messages, change requests, files, history). */

const ACTION_LINK = { invoice: '#/billing', onboarding: '#/forms', handover: '#/handovers', review: null };

function actionRow(a) {
  const link = ACTION_LINK[a.type];
  return h('div', { class: 'action' }, h('span', {}, a.text), link ? h('a', { class: 'btn small primary', href: link }, 'Open') : null);
}

async function projects(view) {
  const out = await get('/api/portal/projects');
  const list = out.projects;
  view.replaceChildren(h('h1', {}, 'Projects'),
    list.length ? h('div', { class: 'list' }, list.map((p) => h('a', { class: 'item', href: '#/project/' + p.id },
      h('div', {}, h('div', { class: 't' }, p.name), h('div', { class: 's' }, p.id + ' · ' + cap(p.service || '') + ' · updated ' + day(p.updatedAt))),
      h('div', { class: 'row' }, p.actions ? pill('due', p.actions + ' for you') : null, progressBar(p.progress, p.name + ' progress'), h('span', { class: 'small-note' }, p.progress + '%'), pill(p.status, p.statusLabel)))))
      : section('', empty('You have no projects yet. When you order a package or we start work for you, it appears here.'), h('a', { class: 'btn', href: '#/order' }, 'Order a package')));
}

async function project(view, id) {
  const p = await get('/api/portal/projects/' + encodeURIComponent(id));
  const reload = () => route();
  const kids = [back('#/projects', 'All projects'),
    h('div', { class: 'row between' }, h('h1', {}, p.name), pill(p.status, p.statusLabel))];

  if (p.actions.length) kids.push(section('What we need from you', ...p.actions.map(actionRow)));

  kids.push(section('Progress',
    h('div', { class: 'row' }, progressBar(p.progress, 'Project progress'), h('b', {}, p.progress + '%'), h('span', { class: 'small-note' }, p.milestonesDone + ' of ' + p.milestonesTotal + ' steps done')),
    p.description ? h('p', {}, p.description) : null,
    h('div', { class: 'two' }, kv('Reference', p.id), kv('Service', cap(p.service || '')), kv('Started', day(p.start) || 'Not yet'), kv('Target date', day(p.target) || 'To be agreed'), kv('Your contact', p.assignedTo || 'We will assign someone shortly')),
    p.milestones.length ? h('div', { class: 'list' }, p.milestones.map((m) => h('div', { class: 'item' },
      h('div', {}, h('div', { class: 't' }, m.title), m.description ? h('div', { class: 's' }, m.description) : null),
      h('div', { class: 'row' }, m.due ? h('span', { class: 'small-note' }, 'due ' + day(m.due)) : null, pill(m.status))))) : null));

  if (p.updates.length) kids.push(section('Updates from us', ...p.updates.map((u) => h('div', { class: 'stack tight' }, h('div', { class: 'small-note' }, day(u.at) + (u.author ? ' · ' + u.author : '')), h('div', { class: 'note-box' }, u.body)))));

  if (p.invoices.length) kids.push(section('Invoices for this project', h('div', { class: 'list' }, p.invoices.map((i) => h('div', { class: 'item' },
    h('div', {}, h('div', { class: 't' }, i.description), h('div', { class: 's' }, i.id + ' · due ' + day(i.due))),
    h('div', { class: 'row' }, h('b', {}, money(i.amount, i.currency)), pill(i.status), i.status === 'unpaid' ? h('a', { class: 'btn small primary', href: '#/billing' }, 'Pay') : null))))));

  kids.push(messagesSection(p, reload));
  kids.push(revisionsSection(p, reload));
  kids.push(filesSection(p, reload));

  if (p.history.length) kids.push(section('History', h('div', { class: 'timeline' }, p.history.slice(0, 40).map((e) => h('div', {}, h('time', {}, when(e.at)), h('span', {}, cap(e.action) + (e.to && e.to !== e.from ? ': ' + cap(e.to) : '') + (e.note ? ' – ' + e.note : '')))))));
  view.replaceChildren(...kids);
}

function messagesSection(p, reload) {
  const body = h('textarea', { maxlength: 3000, required: true, placeholder: 'Write to the team about this project', 'aria-label': 'Message' });
  const thread = h('div', { class: 'thread', tabindex: 0, 'aria-label': 'Messages' }, p.messages.length ? p.messages.map((m) => h('div', { class: 'msg ' + m.from }, h('div', { class: 'by' }, (m.from === 'client' ? 'You' : m.author || 'Vintage team') + ' · ' + when(m.at)), m.body)) : [empty('No messages yet.')]);
  setTimeout(() => { thread.scrollTop = thread.scrollHeight; });
  return section('Messages', thread, h('form', { class: 'form', onsubmit: (ev) => {
    ev.preventDefault();
    run(ev.submitter, async () => { await post('/api/portal/projects/' + p.id + '/messages', { body: body.value.trim() }); toast('Message sent.'); reload(); });
  } }, body, h('div', {}, h('button', { class: 'btn primary', type: 'submit' }, 'Send'))));
}

function revisionsSection(p, reload) {
  const closed = ['completed', 'cancelled', 'enquiry'].includes(p.status);
  const body = h('textarea', { maxlength: 3000, required: true, placeholder: 'Describe the change you would like', 'aria-label': 'Change request' });
  return section('Change requests',
    p.revisions.length ? h('div', { class: 'list' }, p.revisions.map((r) => h('div', { class: 'item' },
      h('div', {}, h('div', { class: 't' }, r.body), r.response ? h('div', { class: 's' }, 'Our reply: ' + r.response) : null, h('div', { class: 's' }, 'Sent ' + day(r.at))), pill(r.status)))) : empty('No change requests yet.'),
    closed ? h('p', { class: 'small-note' }, 'Change requests are not open while the project is ' + p.statusLabel.toLowerCase() + '.') :
      h('form', { class: 'form', onsubmit: (ev) => {
        ev.preventDefault();
        run(ev.submitter, async () => { await post('/api/portal/projects/' + p.id + '/revisions', { body: body.value.trim() }); toast('Change request sent.'); reload(); });
      } }, body, h('div', {}, h('button', { class: 'btn', type: 'submit' }, 'Request a change'))));
}

function filesSection(p, reload) {
  const file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,application/pdf', 'aria-label': 'File to upload' });
  const fileRows = p.files.map((f) => h('div', { class: 'item' },
    h('div', {}, h('div', { class: 't' }, f.name), h('div', { class: 's' }, (f.kind === 'client_upload' ? 'Uploaded by you' : 'From us') + ' · ' + size(f.size) + ' · ' + day(f.addedAt))),
    h('button', { class: 'btn small', type: 'button', onclick: (e) => run(e.currentTarget, () => download('/api/portal/projects/' + p.id + '/files/' + f.id, f.name)) }, 'Download')));
  return section('Files',
    fileRows.length ? h('div', { class: 'list' }, fileRows) : empty('No files yet.'),
    h('form', { class: 'form', onsubmit: (ev) => {
      ev.preventDefault();
      const f = file.files[0]; const bad = checkFile(f, IMG_PDF);
      if (bad) return toast(bad, true);
      run(ev.submitter, async () => { await request('POST', '/api/portal/projects/' + p.id + '/files?name=' + encodeURIComponent(f.name), { file: f }); toast('File uploaded.'); reload(); });
    } }, h('label', {}, 'Send us a file (logo, photos, documents)', file, h('span', { class: 'small-note' }, 'PNG, JPG, WebP or PDF, 5 MB at most. For other types, email them to us.')),
      h('div', {}, h('button', { class: 'btn', type: 'submit' }, 'Upload'))));
}
