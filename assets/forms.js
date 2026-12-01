'use strict';
/* Forms: the 12 onboarding and agreement forms. One renderer draws every form from the definition the API sends. */

const FORM_STATUS = { new: 'Not started', draft: 'In progress', submitted: 'Sent, awaiting review', signed: 'Signed, awaiting countersignature', approved: 'Approved', countersigned: 'Signed by both', corrections_requested: 'Changes needed', prepared: 'Ready to sign' };
const formPill = (s) => pill(s, FORM_STATUS[s] || cap(s));

async function formsList(view) {
  const out = await get('/api/portal/forms');
  const ob = out.onboarding || {};
  const groups = {};
  for (const f of out.forms) (groups[f.group] = groups[f.group] || []).push(f);
  const kids = [h('h1', {}, 'Forms'),
    section('Your onboarding',
      h('div', { class: 'row' }, progressBar(ob.percent, 'Onboarding progress'), h('b', {}, (ob.percent || 0) + '%')),
      h('p', { class: 'muted' }, ob.status === 'completed' ? 'All your forms are approved. Thank you.' : ob.outstanding ? ob.outstanding + ' form' + (ob.outstanding === 1 ? '' : 's') + ' still to complete. Your answers save as you go, so you can leave and come back.' : 'Start with the first form below.'),
      out.outstandingDocs && out.outstandingDocs.length ? h('div', { class: 'banner info inline' }, 'Still needed: ' + out.outstandingDocs.map((d) => (typeof d === 'string' ? d : d.title || d.label)).join(', ')) : null),
    section('How the forms work',
      h('ul', { class: 'help-list' },
        h('li', {}, h('b', {}, 'Start with Client onboarding. '), 'Tick the services you want there, and the forms that match them open straight away.'),
        h('li', {}, h('b', {}, 'Service forms open when they apply to you. '), 'A form for a service you have not ordered stays locked. It unlocks when you order that service or tick it in the onboarding form.'),
        h('li', {}, h('b', {}, 'Agreements are prepared by us. '), 'We create them for you, email you, and they appear here ready to sign. You do not need to do anything until then.')))];
  for (const [g, list] of Object.entries(groups)) {
    kids.push(section(g, h('div', { class: 'list' }, list.map((f) => f.unlocked
      ? h('a', { class: 'item', href: '#/form/' + f.key }, h('div', {}, h('div', { class: 't' }, f.no + ' ' + f.title), h('div', { class: 's' }, f.tagline + (f.note ? ' \u2013 Note from us: ' + f.note : ''))), formPill(f.status))
      : lockedItem(f)))));
  }
  if (out.history && out.history.length) kids.push(section('Recent activity', h('div', { class: 'timeline' }, out.history.slice(0, 15).map((e) => h('div', {}, h('time', {}, when(e.at)), h('span', {}, e.form + ': ' + e.action + (e.detail ? ' – ' + e.detail : '')))))));
  view.replaceChildren(...kids);
}

/** A locked form: says why it is locked and what to do about it. */
function lockedItem(f) {
  const agreement = f.kind === 'agreement';
  return h('div', { class: 'item locked' },
    h('div', {}, h('div', { class: 't' }, f.no + ' ' + f.title), h('div', { class: 's' }, f.reason || 'Not available yet'),
      agreement ? null : h('div', { class: 's' }, h('a', { href: '#/form/onboarding' }, 'Tick this service in the onboarding form'), ' or order it to open this.')),
    pill('off', agreement ? 'We prepare this' : 'Locked until ordered'));
}

/* --- show/hide rules, the same as the server's --- */
function condMet(c, a, ctx) {
  if (!c) return true;
  if (c.any) return c.any.some((x) => condMet(x, a, ctx));
  if (c.realEstate) return ctx.realEstate !== false;
  if (c.service) return !ctx.services.length || ctx.services.includes(c.service);
  const v = a[c.field];
  if (c.equals !== undefined) return v === c.equals;
  if (c.includes !== undefined) return Array.isArray(v) ? v.includes(c.includes) : String(v == null ? '' : v).includes(c.includes);
  return true;
}

async function formPage(view, key) {
  const d = await get('/api/portal/forms/' + encodeURIComponent(key));
  const def = d.def;
  const ctx = d.ctx || { services: [], realEstate: null };
  const answers = JSON.parse(JSON.stringify(d.answers || {}));
  const files = d.files || [];
  const editable = d.editable;
  const isAgreement = def.kind === 'agreement';
  const errors = {};
  const consents = def.consents.map(() => false);
  const body = h('div');
  const saved = h('span', { class: 'small-note', role: 'status' });
  let dirty = false, timer = null, saving = Promise.resolve();

  const save = () => {
    clearTimeout(timer);
    if (!dirty || !editable || isAgreement) return saving;
    dirty = false;
    saving = patch('/api/portal/forms/' + key, { answers }).then(() => { saved.textContent = 'Saved ' + new Date().toLocaleTimeString(); }, (e) => { dirty = true; saved.textContent = 'Not saved: ' + e.message; });
    return saving;
  };
  const changed = () => { dirty = true; saved.textContent = 'Unsaved changes...'; clearTimeout(timer); timer = setTimeout(save, 1500); };
  const redraw = () => { const y = window.scrollY; draw(); window.scrollTo(0, y); };
  const pendingLeave = () => { save(); };
  window.addEventListener('hashchange', pendingLeave, { once: true });
  // closing or reloading the page inside the 1.5 second window must not lose what was typed
  window.addEventListener('pagehide', () => {
    if (!dirty || !editable || isAgreement) return;
    dirty = false;
    try { fetch(API + '/api/portal/forms/' + key, { method: 'PATCH', credentials: 'include', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ answers }) }); } catch { /* best effort */ }
  }, { once: true });

  const input = (f) => {
    const lab = h('span', {}, f.label, f.required ? h('span', { class: 'muted' }, ' (required)') : null);
    const help = f.help ? h('span', { class: 'small-note' }, f.help) : null;
    const err = errors[f.id] ? h('span', { class: 'q-err', role: 'alert' }, errors[f.id]) : null;
    const dis = !editable;
    const wrap = (...k) => h('div', { class: 'q', id: 'q-' + f.id }, ...k, err);
    if (f.type === 'note') return h('div', { class: 'q' }, f.body ? f.body.split(/\n\s*\n/).map((p) => h('p', { class: 'note-box' }, p)) : null, f.table ? h('div', { class: 'tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, f.table.head.map((t) => h('th', {}, t)))), h('tbody', {}, f.table.rows.map((r) => h('tr', {}, r.map((c) => h('td', {}, c))))))) : null);
    if (f.type === 'textarea') return wrap(h('label', {}, lab, h('textarea', { maxlength: f.max || 4000, disabled: dis, placeholder: f.placeholder, value: answers[f.id] || '', oninput: (e) => { answers[f.id] = e.target.value; changed(); } }), help));
    if (['text', 'email', 'tel', 'date', 'number', 'url'].includes(f.type)) {
      const el = h('input', { type: f.type === 'number' ? 'text' : f.type, inputmode: f.type === 'number' ? 'decimal' : null, maxlength: f.max, disabled: dis, placeholder: f.placeholder, value: answers[f.id] || '', oninput: (e) => { answers[f.id] = e.target.value; changed(); } });
      return wrap(h('label', {}, lab, f.prefix ? h('span', { class: 'row' }, h('span', {}, f.prefix), el) : el, help));
    }
    if (f.type === 'radio' || f.type === 'checks') {
      const multi = f.type === 'checks';
      const cur = answers[f.id];
      const has = (o) => (multi ? Array.isArray(cur) && cur.includes(o) : cur === o);
      const otherVal = multi ? ((Array.isArray(cur) ? cur : []).find((x) => /^Other: /.test(x)) || '') : (typeof cur === 'string' && /^Other: /.test(cur) ? cur : '');
      const opts = (f.options || []).map((o) => h('label', { class: 'opt' }, h('input', { type: multi ? 'checkbox' : 'radio', name: f.id, disabled: dis, checked: has(o), onchange: (e) => {
        if (multi) { const a = Array.isArray(answers[f.id]) ? answers[f.id].slice() : []; const i = a.indexOf(o); if (e.target.checked && i < 0) a.push(o); if (!e.target.checked && i >= 0) a.splice(i, 1); answers[f.id] = a; }
        else answers[f.id] = o;
        changed(); redraw();
      } }), o));
      if (f.other) {
        const txt = h('input', { type: 'text', maxlength: 200, disabled: dis, placeholder: 'Other (please specify)', value: otherVal.replace(/^Other: /, ''), oninput: (e) => {
          const v = e.target.value.trim(); const o = v ? 'Other: ' + v : '';
          if (multi) { const a = (Array.isArray(answers[f.id]) ? answers[f.id] : []).filter((x) => !/^Other: /.test(x)); if (o) a.push(o); answers[f.id] = a; } else answers[f.id] = o;
          changed();
        } });
        opts.push(h('div', { class: 'opt' }, h('span', { class: 'muted' }, 'Other:'), txt));
      }
      return wrap(h('fieldset', { style: 'border:0;padding:0;margin:0;display:grid;gap:6px' }, h('legend', { style: 'padding:0;margin-bottom:6px' }, lab), help, ...opts));
    }
    if (f.type === 'table') {
      const t = answers[f.id] = answers[f.id] && typeof answers[f.id] === 'object' ? answers[f.id] : {};
      return wrap(h('div', {}, lab), help, h('div', { class: 'tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, ''), (f.cols || []).map((c) => h('th', {}, c.label)))),
        h('tbody', {}, (f.rows || []).map((r) => h('tr', {}, h('td', {}, r.editLabel ? h('input', { type: 'text', maxlength: 80, disabled: dis, 'aria-label': r.label, placeholder: r.label, value: (t[r.id] && t[r.id].label) || '', oninput: (e) => { (t[r.id] = t[r.id] || {}).label = e.target.value; changed(); } }) : r.label),
          (f.cols || []).map((c) => h('td', {}, c.type === 'radio'
            ? h('select', { disabled: dis, 'aria-label': r.label + ' ' + c.label, onchange: (e) => { (t[r.id] = t[r.id] || {})[c.id] = e.target.value; changed(); } }, h('option', { value: '' }, '-'), (c.options || r.options || []).map((o) => h('option', { value: o, selected: t[r.id] && t[r.id][c.id] === o }, o)))
            : h('input', { type: 'text', maxlength: 300, disabled: dis, 'aria-label': r.label + ' ' + c.label, value: (t[r.id] && t[r.id][c.id]) || '', oninput: (e) => { (t[r.id] = t[r.id] || {})[c.id] = e.target.value; changed(); } })))))))));
    }
    if (f.type === 'file') {
      const mine = files.filter((x) => x.field === f.id);
      const pick = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,application/pdf', disabled: dis, 'aria-label': f.label });
      const list = h('div', { class: 'stack tight' }, mine.map((x) => h('div', { class: 'row' }, h('button', { class: 'btn link', type: 'button', onclick: (e) => run(e.currentTarget, () => download('/api/portal/forms/' + key + '/files/' + x.id, x.name)) }, x.name), h('span', { class: 'small-note' }, size(x.size)),
        dis ? null : h('button', { class: 'btn small danger', type: 'button', onclick: (e) => run(e.currentTarget, async () => { const r = await del('/api/portal/forms/' + key + '/files/' + x.id); files.splice(0, files.length, ...r.files); redraw(); }) }, 'Remove'))));
      return wrap(h('div', {}, lab), help, list, dis ? null : h('div', { class: 'row' }, pick, h('button', { class: 'btn small', type: 'button', onclick: (e) => {
        const file = pick.files[0]; const bad = checkFile(file, IMG_PDF); if (bad) return toast(bad, true);
        run(e.currentTarget, async () => { const r = await request('POST', '/api/portal/forms/' + key + '/files?field=' + encodeURIComponent(f.id) + '&name=' + encodeURIComponent(file.name), { file }); files.splice(0, files.length, ...r.files); toast('File added.'); redraw(); });
      } }, 'Upload')));
    }
    return null;
  };

  const suggest = d.suggest && Object.keys(d.suggest).length && editable && !isAgreement
    ? h('div', { class: 'banner info inline' }, 'We can fill in some answers from your other forms. ', h('button', { class: 'btn small', type: 'button', onclick: () => { for (const [k, v] of Object.entries(d.suggest)) if (answers[k] == null || answers[k] === '') answers[k] = v; changed(); redraw(); } }, 'Use them')) : null;

  const signName = h('input', { type: 'text', autocomplete: 'name', maxlength: 120, disabled: !editable, placeholder: 'Type your full name', value: (d.signed && d.signed.name) || '' });

  function draw() {
    const kids = [];
    if (d.adminNote) kids.push(h('div', { class: 'banner info inline' }, 'Note from us: ' + d.adminNote));
    if (d.status === 'corrections_requested') kids.push(h('div', { class: 'banner inline' }, 'We asked for some changes. Please update the form and send it again.'));
    if (!editable) kids.push(h('div', { class: 'banner good inline' }, d.signed ? 'Signed by ' + d.signed.name + ' on ' + when(d.signed.at) + '.' : 'This form has been sent.' , d.counter ? ' Countersigned by ' + d.counter.name + ' (' + d.counter.role + ') on ' + when(d.counter.at) + '.' : ''));
    if (suggest) kids.push(suggest);
    for (const s of def.sections) {
      const fs = s.fields.filter((f) => condMet(f.showIf, answers, ctx));
      if (!fs.length) continue;
      kids.push(h('section', { class: 'card stack' }, h('h2', {}, s.title), s.intro ? h('p', { class: 'muted' }, s.intro) : null, ...fs.map(input)));
    }
    const confirm = h('section', { class: 'card stack' }, h('h2', {}, isAgreement ? 'Sign this agreement' : 'Confirm and send'),
      ...def.consents.map((c, i) => h('label', { class: 'opt', style: 'display:flex;gap:8px;color:var(--text);font-size:14px' }, h('input', { type: 'checkbox', disabled: !editable, checked: consents[i] || !editable, onchange: (e) => { consents[i] = e.target.checked; } }), c)),
      errors.consents ? h('p', { class: 'q-err', role: 'alert' }, errors.consents) : null,
      errors.signedName ? h('p', { class: 'q-err', role: 'alert' }, errors.signedName) : null,
      h('label', {}, isAgreement ? 'Your full name (this is your signature)' : 'Your full name (confirms you are sending this)', signName),
      editable ? h('div', { class: 'row' },
        h('button', { class: 'btn primary', type: 'button', onclick: (e) => run(e.currentTarget, submit) }, isAgreement ? 'Sign agreement' : 'Send form'),
        isAgreement ? null : h('button', { class: 'btn', type: 'button', onclick: (e) => run(e.currentTarget, async () => { dirty = true; await save(); toast('Progress saved.'); }) }, 'Save and finish later'), saved) : null,
      d.id ? h('button', { class: 'btn small', type: 'button', onclick: (e) => run(e.currentTarget, () => download('/api/portal/forms/' + key + '/document', def.no + '-' + key + '.html')) }, 'Download a copy') : null);
    kids.push(confirm);
    body.replaceChildren(...kids);
  }

  async function submit() {
    Object.keys(errors).forEach((k) => delete errors[k]);
    clearTimeout(timer); dirty = false;
    try {
      await post('/api/portal/forms/' + key + '/submit', { answers, signedName: signName.value.trim(), consents });
      toast(isAgreement ? 'Signed. Thank you.' : 'Form sent. We emailed you a copy.');
      route();
    } catch (e) {
      if (e.status === 422 && e.fields) {
        Object.assign(errors, e.fields);
        redraw();
        const first = Object.keys(e.fields).find((k) => document.getElementById('q-' + k));
        const el = first ? document.getElementById('q-' + first) : document.querySelector('.q-err');
        if (el) el.scrollIntoView({ block: 'center' });
        toast('Please check the highlighted questions.', true);
      } else throw e;
    }
  }

  draw();
  view.replaceChildren(back('#/forms', 'All forms'), h('div', { class: 'row between' }, h('h1', {}, def.no + ' ' + def.title), formPill(d.status)),
    def.intro ? h('p', { class: 'muted' }, def.intro) : null, body);
}
