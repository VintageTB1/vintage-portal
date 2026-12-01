'use strict';
/* Account (password, email confirmation) and Team (organisation members and invitations). */

async function accountPage(view) {
  const me = (await get('/api/auth/me')).user;
  const cur = h('input', { type: 'password', autocomplete: 'current-password', required: true });
  const nw = h('input', { type: 'password', autocomplete: 'new-password', required: true, minlength: 10 });
  view.replaceChildren(h('h1', {}, 'Account'),
    section('Your details', kv('Name', me.name), kv('Email', me.email), kv('Email status', me.emailVerified ? 'Confirmed' : 'Not confirmed yet'),
      me.emailVerified ? null : h('div', {}, h('button', { class: 'btn', type: 'button', onclick: resendVerification }, 'Send a new confirmation link'))),
    section('Change password', h('form', { class: 'form', onsubmit: (ev) => {
      ev.preventDefault();
      run(ev.submitter, async () => { await post('/api/auth/change-password', { currentPassword: cur.value, newPassword: nw.value }); cur.value = ''; nw.value = ''; toast('Password changed. Other devices were signed out.'); });
    } }, field('Current password', cur), field('New password', nw, 'At least 10 characters.'), h('div', {}, h('button', { class: 'btn primary', type: 'submit' }, 'Change password')))));
}

async function teamPage(view) {
  const out = await get('/api/portal/organisation');
  const orgs = out.organisations || [];
  const kids = [h('h1', {}, 'Team'), h('p', { class: 'muted' }, 'Invite colleagues to see your invoices, projects and orders. Members can view everything. Administrators can also pay invoices and manage the team.')];
  if (!orgs.length) kids.push(section('', empty('No organisation yet.')));
  for (const o of orgs) kids.push(orgCard(o));
  view.replaceChildren(...kids);
}

function orgCard(o) {
  const admin = o.yourRole === 'admin';
  const box = h('div', { class: 'stack' });
  const reload = () => route();
  const email = h('input', { type: 'email', required: true, autocomplete: 'off', placeholder: 'colleague@company.com', 'aria-label': 'Email to invite' });
  const role = h('select', { 'aria-label': 'Role' }, h('option', { value: 'member' }, 'Member (view only)'), h('option', { value: 'admin' }, 'Administrator (can also pay)'));
  const members = h('div', { class: 'list' }, o.members.map((m) => h('div', { class: 'item' },
    h('div', {}, h('div', { class: 't' }, m.name), h('div', { class: 's' }, m.email)),
    h('div', { class: 'row' }, pill(m.role === 'admin' ? 'active' : 'off', m.role === 'admin' ? 'Administrator' : 'Member'),
      admin && !(o.id === 'org_' + m.id) ? confirmButton('Remove', async () => { await post('/api/portal/organisations/' + o.id + '/members/' + m.id + '/remove'); toast('Removed.'); reload(); }, 'danger') : null))));
  box.append(members);
  if (admin) {
    const invites = h('div', { class: 'stack tight' });
    get('/api/portal/organisations/' + o.id + '/invites').then((r) => {
      invites.replaceChildren(r.invites.length ? h('h3', {}, 'Waiting to join') : null, ...r.invites.map((i) => h('div', { class: 'item' },
        h('div', {}, h('div', { class: 't' }, i.email), h('div', { class: 's' }, (i.role === 'admin' ? 'Administrator' : 'Member') + ' · expires ' + day(i.expiresAt))),
        h('button', { class: 'btn small', type: 'button', onclick: (e) => run(e.currentTarget, async () => { await post('/api/portal/organisations/' + o.id + '/invites/' + i.id + '/revoke'); toast('Invitation cancelled.'); reload(); }) }, 'Cancel'))));
    }).catch(() => {});
    box.append(invites, h('form', { class: 'form', onsubmit: (ev) => {
      ev.preventDefault();
      run(ev.submitter, async () => { await post('/api/portal/organisations/' + o.id + '/invites', { email: email.value.trim(), role: role.value }); toast('Invitation sent. The link works for 7 days.'); reload(); });
    } }, h('h3', {}, 'Invite someone'), h('div', { class: 'two' }, field('Email', email), field('Role', role)), h('div', {}, h('button', { class: 'btn primary', type: 'submit' }, 'Send invitation'))));
  } else if (o.id !== 'org_' + (window.__me && window.__me.id)) {
    box.append(h('div', {}, confirmButton('Leave this organisation', async () => { await post('/api/portal/organisations/' + o.id + '/members/' + window.__me.id + '/remove'); toast('You left the organisation.'); reload(); }, 'danger')));
  }
  return section(o.name, h('p', { class: 'small-note' }, 'Your role: ' + (admin ? 'Administrator' : 'Member')), box);
}
