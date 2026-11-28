// Admin views: tabs, people, categories, users, invitations, audit, account, style guide.
export default `async function show(tab) {
  CUR = tab; if (location.hash !== '#' + tab) history.pushState(null, '', '#' + tab);
  mode(false, 'Admin');
  try {
    const d = await api('GET', '/' + (tab === 'account' ? 'me' : tab)); app.replaceChildren(nav(tab)); const nm = tab[0].toUpperCase() + tab.slice(1); const h1 = document.getElementById('ttl'); if (h1) { h1.textContent = nm; h1.tabIndex = -1; document.title = nm + ' | Moderatornos admin'; setTimeout(() => h1.focus({ preventScroll: true }), 0); }
    const wrapT = () => { for (const t of app.querySelectorAll('table')) { if (t.parentElement.classList.contains('tw')) continue; const w = el('div', { class: 'tw', tabindex: '0', role: 'region', 'aria-label': (nm0(t) || 'Table') + ', scrolls sideways when narrow' }); t.replaceWith(w); w.append(t); } };
    if (tab === 'people') { CATS = (await api('GET', '/categories')).data; peopleList(d.data); } else if (tab === 'solutions') solList(d.data); else if (tab === 'categories') catList(d.data); else if (tab === 'users') userList(d.data); else if (tab === 'invitations') invList(d.data); else if (tab === 'audit') auditList(d.data); else if (tab === 'birthdays') birthdayList(d.data); else accountView(d);
    wrapT();
  } catch (x) { if (x.status === 401) login(); else say(x.message, true); }
}
let CATS = [];
function peopleList(rows) {
  const ptbl = el('table', {}, el('tr', {}, ['ID', 'Name', 'Country', 'Joined', 'Photo', 'On site', 'Actions'].map((h) => el('th', {}, h === 'Actions' ? el('span', { class: 'sr' }, h) : h))),
    rows.map((p) => el('tr', {}, el('td', {}, p.id), el('td', {}, p.display_name), el('td', {}, p.country_code ?? ''), el('td', {}, p.joined_on ?? ''), el('td', {}, p.has_photo ? 'yes' : ''), el('td', {}, p.hidden ? el('span', { class: 'badge' }, 'Hidden') : 'Shown'), el('td', {}, el('button', { 'aria-label': 'Edit ' + p.display_name, onclick: () => personForm(p) }, 'Edit')))));
  const addBtn = el('button', { type: 'button', onclick: async () => { const rr = await formBox('Add person', [{ label: 'Name (optional when you enter a Discord id)', value: '', name: 'name' }, { label: 'Discord id (optional, 17 to 20 digits)', value: '', name: 'discord_id' }], 'Add person'); if (!rr) return; try { const r = await api('POST', '/people', { display_name: rr[0] || null, discord_id: rr[1] || null }); const pl = (await api('GET', '/people')).data; await show('people'); say(r.note || 'Person added. Choose a category so they show on the site.', !!r.note); const np = pl.find((x) => x.id === r.id); if (np) personForm(np); } catch (x) { say(x.message, true); } } }, 'Add person');
  const nd = rows.filter((p) => p.has_discord_id).length;
  const syncBtn = el('button', { type: 'button', onclick: async () => { if (!nd) { say('No one has a Discord id yet.', true); return; } syncBtn.disabled = true; syncBtn.textContent = 'Syncing...'; syncBtn.setAttribute('aria-busy', 'true'); let ok = 0, miss = 0, fail = 0; try { for (let i = 0; i < Math.ceil(nd / 10); i++) { const r = (await api('POST', '/people/sync', {})).result; const m = /(\\d+) synced, (\\d+) not found, (\\d+) failed/.exec(r); if (m) { ok += Number(m[1]); miss += Number(m[2]); fail += Number(m[3]); } } await show('people'); say('Discord sync done: ' + ok + ' updated, ' + miss + ' not found, ' + fail + ' failed.', !!(miss || fail)); } catch (x) { say(x.message, true); syncBtn.disabled = false; syncBtn.textContent = 'Sync Discord now'; syncBtn.removeAttribute('aria-busy'); } } }, 'Sync Discord now');
  app.append(el('div', { class: 'actions' }, addBtn, ME.role === 'admin' ? syncBtn : ''), filterBox(ptbl, 'Search people by name or country'), ptbl);
}
function personForm(p) {
  const have = new Set(String(p.category_ids ?? '').split(',').filter(Boolean).map(Number));
  const cats = el('div', {}, CATS.map((c) => { const i = el('input', { type: 'checkbox', 'data-cat': c.id }); i.checked = have.has(c.id); return el('label', {}, i, ' ' + c.name); }));
  const prev = el('img', { alt: '', width: 96, height: 96, src: p.avatar_path ? '/storage/avatars/' + p.avatar_path.split('/').slice(1).join('/') : '' }); if (!p.has_photo) prev.hidden = true;
  const file = el('input', { type: 'file', 'aria-label': 'Photo file (PNG, JPEG, GIF or WebP, up to 1 MB)', accept: 'image/png,image/jpeg,image/gif,image/webp' });
  file.onchange = () => { const f = file.files[0]; fieldErr(file, ''); if (f && f.size > 1048576) { fieldErr(file, 'This photo is ' + (f.size / 1048576).toFixed(1) + ' MB. The limit is 1 MB. Choose a smaller one.'); file.value = ''; return; } if (f) { prev.src = URL.createObjectURL(f); prev.hidden = false; } };
  const saveBtn = el('button', {}, 'Save'); let dirty = false;
  const f = el('form', { class: 'cols', oninput: () => { dirty = true; }, onsubmit: async (e) => { e.preventDefault(); const b = {}; for (const n of ['display_name', 'country_code', 'website', 'bio', 'joined_on', 'left_on', 'joined_precision', 'left_precision']) b[n] = val(f, n); for (const n of ['use_discord_name', 'hide_discord_avatar']) b[n] = val(f, n); const did = val(f, 'discord_id');
      saveBtn.disabled = true; saveBtn.textContent = 'Saving...';
      try { const pf = file.files[0]; if (pf) { if (pf.size > 1048576) { fieldErr(file, 'This photo is ' + (pf.size / 1048576).toFixed(1) + ' MB. The limit is 1 MB. Nothing was saved.'); file.focus(); return; }
          const r = await fetch('/admin-api/people/' + p.id + '/photo', { method: 'PUT', headers: { 'content-type': pf.type }, body: pf, credentials: 'same-origin' }); if (!r.ok) { const m = (await r.json().catch(() => ({}))).message || 'Photo upload failed'; fieldErr(file, m + ' Nothing else was saved.'); file.focus(); return; } }
        await api('PUT', '/people/' + p.id, b); let dnote = ''; if (did !== (p.discord_id ?? null)) dnote = (await api('PUT', '/people/' + p.id + '/discord', { discord_id: did })).note || ''; const ids = [...cats.querySelectorAll('input')].filter((i) => i.checked).map((i) => Number(i.getAttribute('data-cat'))); await api('PUT', '/people/' + p.id + '/categories', { ids });
        await show('people'); say(dnote || 'Saved ' + (b.display_name || ''), !!dnote); } catch (x) { say(x.message, true); } finally { saveBtn.disabled = false; saveBtn.textContent = 'Save'; } } },
    el('h2', {}, 'Edit person ' + p.id), field('Display name', txt('display_name', p.display_name)), field('Country code (2 letters, e.g. NL)', txt('country_code', p.country_code)), field('Website', txt('website', p.website)), field('Bio', area('bio', p.bio)),
    field('Joined', txt('joined_on', p.joined_on, 'date')), field('Joined precision', sel('joined_precision', [['', ''], ['day', 'day'], ['month', 'month'], ['year', 'year']], p.joined_precision)),
    field('Left', txt('left_on', p.left_on, 'date')), field('Left precision', sel('left_precision', [['', ''], ['day', 'day'], ['month', 'month'], ['year', 'year']], p.left_precision)),
    field('Discord id (17 to 20 digits, leave empty for none)', txt('discord_id', p.discord_id)), field('Show Discord name instead', chk('use_discord_name', p.use_discord_name)), field('Hide Discord avatar', chk('hide_discord_avatar', p.hide_discord_avatar)),
    el('h3', {}, 'Categories'), cats, el('h3', {}, 'Photo (PNG, JPEG, GIF or WebP, up to 1 MB)'), el('div', {}, prev, file),
    p.has_photo ? el('button', { type: 'button', onclick: async () => { if (!(await confirmBox('Remove the uploaded photo?', '', 'Remove photo', true))) return; try { await api('DELETE', '/people/' + p.id + '/photo', {}); await show('people'); say('Photo removed'); } catch (x) { say(x.message, true); } } }, 'Remove photo') : '',
    el('h3', {}, 'On the public site'), el('p', {}, p.hidden ? 'This person is hidden from the public site. Their details are kept.' : 'This person is shown on the public site once they are in a category.'),
    el('div', { class: 'actions' }, el('button', { type: 'button', onclick: async () => { if (!p.hidden && !(await confirmBox('Hide ' + p.display_name + ' from the public site?', 'They disappear from the people list and their page. Nothing is deleted, and you can show them again at any time.', 'Hide from site', true))) return; try { await api('PUT', '/people/' + p.id + '/hidden', { hidden: !p.hidden }); await show('people'); say(p.hidden ? 'Shown on the site again' : 'Hidden from the site'); } catch (x) { say(x.message, true); } } }, p.hidden ? 'Show on site' : 'Hide from site'),
      ME.role === 'admin' ? el('button', { type: 'button', class: 'danger', onclick: async () => { if (!(await confirmBox('Delete ' + p.display_name + ' permanently?', 'This removes the person, their photo and their category links. It cannot be undone. A birthday entry linked to them stays, without the link. To only take them off the site, use Hide instead.', 'Delete permanently', true))) return; try { await api('DELETE', '/people/' + p.id, {}); await show('people'); say('Deleted ' + p.display_name); } catch (x) { say(x.message, true); } } }, 'Delete permanently') : ''),
    el('div', { class: 'actions bar' }, saveBtn, el('button', { type: 'button', onclick: async () => { if (dirty && !(await confirmBox('Discard your changes?', 'You changed this person and have not saved.', 'Discard changes', true))) return; show('people'); } }, 'Cancel')));
  app.replaceChildren(nav('people'), f);
}
function catList(rows) {
  const f = el('form', { onsubmit: async (e) => { e.preventDefault(); try { await api('POST', '/categories', { name: f.name.value, slug: f.slug.value, sort_order: Number(f.sort_order.value || 0) }); await show('categories'); say('Added'); } catch (x) { say(x.message, true); } } },
    el('h2', { class: 'h3' }, 'Add category'), field('Name', txt('name', '')), field('Slug', txt('slug', '')), field('Sort order', txt('sort_order', '0')), el('button', {}, 'Add'));
  app.append(el('table', {}, el('tr', {}, ['ID', 'Name', 'Slug', 'Order', 'Move', 'Actions'].map((h) => el('th', {}, h === 'Actions' ? el('span', { class: 'sr' }, h) : h))), rows.map((c) => el('tr', {}, el('td', {}, c.id), el('td', {}, c.name), el('td', {}, c.slug), el('td', {}, c.sort_order),
    el('td', {}, ['Up', 'Down'].map((dir) => { const i = rows.indexOf(c), j = dir === 'Up' ? i - 1 : i + 1; return el('button', { 'aria-label': 'Move ' + c.name + ' ' + dir.toLowerCase(), disabled: j < 0 || j >= rows.length, onclick: async () => { const ids = rows.map((x) => x.id); ids.splice(j, 0, ids.splice(i, 1)[0]); try { await api('PUT', '/categories/order', { ids }); await show('categories'); const nb = [...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Move ' + c.name + ' ' + dir.toLowerCase() && !b.disabled) || [...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Move ' + c.name + ' ' + (dir === 'Up' ? 'down' : 'up') && !b.disabled); if (nb) setTimeout(() => nb.focus(), 80); say('Moved ' + c.name + ' ' + dir.toLowerCase()); } catch (x) { say(x.message, true); } } }, dir); })),
    el('td', {}, el('button', { 'aria-label': 'Rename ' + c.name, onclick: async () => { const rr = await formBox('Rename category', [{ label: 'Name', value: c.name, name: 'name' }, { label: 'Slug (lowercase letters, numbers, dashes)', value: c.slug, name: 'slug' }], 'Save'); if (!rr) return; const name = rr[0], slug = rr[1]; try { await api('PUT', '/categories/' + c.id, { name, slug, sort_order: c.sort_order }); await show('categories'); say('Renamed to ' + name); } catch (x) { say(x.message, true); } } }, 'Rename'),
      el('button', { class: 'danger', 'aria-label': 'Delete category ' + c.name, onclick: async () => { if (!(await confirmBox('Delete category ' + c.name + '?', 'A category can only be deleted when no one is in it. If people are still in it, move them to another category first.', 'Delete category', true))) return; try { await api('DELETE', '/categories/' + c.id, {}); await show('categories'); } catch (x) { say(x.message, true); } } }, 'Delete'))))), f);
}
function userList(rows) {
  app.append(el('table', {}, el('tr', {}, ['ID', 'Username', 'Role', '2FA', 'Actions'].map((h) => el('th', {}, h === 'Actions' ? el('span', { class: 'sr' }, h) : h))), rows.map((u) => el('tr', {}, el('td', {}, u.id), el('td', {}, u.username), el('td', {}, u.role), el('td', {}, u.totp_enabled ? 'on' : 'off'),
    el('td', {}, el('button', { 'aria-label': 'Reset link for ' + u.username, onclick: async () => { try { const r = await api('POST', '/users/' + u.id + '/reset-link', {}); linkBox('One-time password reset link for ' + r.username + ' (valid ' + r.expires_in_hours + ' hours, works once). Send it only to them.', r.link); } catch (x) { say(x.message, true); } } }, 'Reset link'), u.username === ME.username ? el('span', { class: 'mut' }, ' This is you') : el('button', { 'aria-label': (u.role === 'admin' ? 'Make editor: ' : 'Make admin: ') + u.username, onclick: async () => { const nr = u.role === 'admin' ? 'editor' : 'admin'; if (!(await confirmBox('Make ' + u.username + ' ' + nr + '?', nr === 'admin' ? 'Admins can manage users, invitations, categories, birthdays and the audit log.' : 'Editors can edit people and solutions only.', 'Make ' + nr))) return; try { await api('PUT', '/users/' + u.id, { role: nr }); await show('users'); say(u.username + ' is now ' + nr); } catch (x) { say(x.message, true); } } }, u.role === 'admin' ? 'Make editor' : 'Make admin'),
      u.username === ME.username ? '' : el('button', { class: 'danger', 'aria-label': 'Delete user ' + u.username, onclick: async () => { if (!(await confirmBox('Delete user ' + u.username + '?', 'They can no longer sign in.', 'Delete user', true))) return; try { await api('DELETE', '/users/' + u.id, {}); await show('users'); say('User deleted'); } catch (x) { say(x.message, true); } } }, 'Delete'))))));
}
function invList(rows) {
  const f = el('form', { onsubmit: async (e) => { e.preventDefault(); try { const r = await api('POST', '/invitations', { label: f.label.value, role: f.role.value, expires_in_days: Number(f.days.value || 7) }); await show('invitations'); showLink(r.link, f.label.value); } catch (x) { say(x.message, true); } } },
    el('h2', { class: 'h3' }, 'New invitation'), field('Label', txt('label', '')), field('Role', sel('role', [['editor', 'editor'], ['admin', 'admin']], 'editor')), field('Valid for', sel('days', [['1', '1 day'], ['7', '7 days'], ['30', '30 days']], '7')), el('button', {}, 'Create link'));
  const showLink = (l, who) => linkBox('Invitation link' + (who ? ' for ' + who : '') + '. Send it only to the invited person.', l);
  app.append(el('table', {}, el('tr', {}, ['ID', 'Label', 'Role', 'Status', 'Actions'].map((h) => el('th', {}, h === 'Actions' ? el('span', { class: 'sr' }, h) : h))), rows.map((i) => { const open = !i.used_at && i.expires_at > Date.now() / 1000;
    return el('tr', {}, el('td', {}, i.id), el('td', { class: 'cut' }, i.label ?? ''), el('td', {}, i.role), el('td', {}, i.used_at ? 'used by ' + (i.used_by ?? 'a deleted user') : (open ? 'open' : 'expired')),
      el('td', {}, open ? el('button', { 'aria-label': 'Show link for invitation ' + (i.label || i.id), onclick: async () => { try { showLink((await api('GET', '/invitations/' + i.id + '/link')).link, i.label); } catch (x) { say(x.message, true); } } }, 'Show link') : '', el('button', { class: 'danger', 'aria-label': 'Delete invitation ' + (i.label || i.id), onclick: async () => { if (!(await confirmBox('Delete invitation ' + (i.label || '#' + i.id) + '?', 'The link stops working.', 'Delete invitation', true))) return; try { await api('DELETE', '/invitations/' + i.id, {}); await show('invitations'); say('Invitation deleted'); } catch (x) { say(x.message, true); } } }, 'Delete'))); })), f);
}
function auditText(r) {
  const m = r.method, p = String(r.path).replace('/admin-api', ''); let x;
  const T = [[/^\\/people\\/sync$/, { POST: 'Ran the Discord sync' }], [/^\\/categories\\/order$/, { PUT: 'Changed the order of the categories' }], [/^\\/people$/, { POST: 'Added a person' }], [/^\\/people\\/(\\d+)\\/hidden$/, { PUT: 'Hid or showed person #' }], [/^\\/people\\/(\\d+)\\/discord$/, { PUT: 'Changed the Discord id of person #' }], [/^\\/people\\/(\\d+)\\/photo$/, { PUT: 'Changed the photo of person #', DELETE: 'Removed the photo of person #' }], [/^\\/people\\/(\\d+)\\/categories$/, { PUT: 'Changed the categories of person #' }], [/^\\/people\\/(\\d+)$/, { PUT: 'Edited person #', DELETE: 'Deleted person #' }],
    [/^\\/solutions\\/(\\d+)\\/revisions\\/(\\d+)\\/restore$/, { POST: 'Restored an older version of solution #' }], [/^\\/solutions\\/(\\d+)$/, { PUT: 'Edited solution #', DELETE: 'Deleted solution #' }],
    [/^\\/categories\\/(\\d+)$/, { PUT: 'Edited category #', DELETE: 'Deleted category #' }], [/^\\/users\\/(\\d+)\\/reset-link$/, { POST: 'Created a password reset link for user #' }], [/^\\/users\\/(\\d+)$/, { PUT: 'Changed the role of user #', DELETE: 'Deleted user #' }],
    [/^\\/invitations\\/(\\d+)$/, { DELETE: 'Deleted invitation #' }], [/^\\/birthdays\\/(\\d+)$/, { PUT: 'Edited birthday #', DELETE: 'Deleted birthday #' }]];
  for (const [re, mm] of T) { const g = re.exec(p); if (g && mm[m]) return mm[m] + (g[1] ?? ''); }
  const S = { 'POST /solutions': 'Created a solution', 'POST /categories': 'Added a category', 'POST /invitations': 'Created an invitation', 'POST /birthdays': 'Added a birthday', 'POST /images': 'Uploaded an image', 'POST /me/password': 'Changed own password', 'POST /2fa/setup': 'Started two-factor setup', 'POST /2fa/enable': 'Turned on two-factor sign-in', 'POST /2fa/disable': 'Turned off two-factor sign-in', 'POST /accept': 'Accepted an invitation', 'POST /reset': 'Reset a password' };
  return S[m + ' ' + p] || (m + ' ' + p);
}
const pad2 = (n) => String(n).padStart(2, '0');
const fmtWhen = (ts) => { const d = new Date(ts * 1000); return pad2(d.getDate()) + '/' + pad2(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()); };
function auditList(rows) {
  const PAGE = 50;
  const row = (r) => el('tr', {}, el('td', {}, fmtWhen(r.ts)), el('td', { class: 'wrap' }, r.username), el('td', { class: 'wrap' }, auditText(r)), el('td', { class: 'wrap' }, (r.fields ?? '').split(',').filter(Boolean).join(', ')), el('td', {}, r.status < 300 ? 'Done' : 'Failed'));
  const t = el('table', { class: 'audit' }, el('tr', {}, ['When', 'User', 'What happened', 'Fields changed', 'Result'].map((h) => el('th', {}, h))));
  let shown = 0;
  const info = el('p', { class: 'mut', 'aria-live': 'polite' });
  const more = el('button', { type: 'button' }, '');
  const draw = () => {
    const next = Math.min(rows.length, shown + PAGE); rows.slice(shown, next).forEach((r) => t.append(row(r))); shown = next;
    const left = rows.length - shown;
    info.textContent = rows.length ? 'Showing ' + shown + ' of ' + rows.length + ' actions.' : 'No actions recorded yet.';
    more.hidden = left <= 0; more.textContent = 'Show ' + Math.min(PAGE, left) + ' more';
  };
  more.onclick = () => { const first = shown; draw(); const r = t.rows[first + 1]; if (r) { r.tabIndex = -1; r.focus({ preventScroll: true }); } };
  draw();
  app.append(el('p', { class: 'mut' }, 'The last 200 actions. Times are in your local time, day/month/year.'), t, info, more);
}
function qrSvg(rows) {
  if (!rows || !rows.length) return '';
  const n = rows.length, NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 ' + (n + 2) + ' ' + (n + 2)); s.setAttribute('class', 'qr'); s.setAttribute('role', 'img'); s.setAttribute('aria-label', 'QR code with the authenticator secret. The same secret is written below.'); s.setAttribute('shape-rendering', 'crispEdges');
  const p = document.createElementNS(NS, 'path'); let d = ''; rows.forEach((row, y) => { for (let x = 0; x < n; x++) if (row[x] === '1') d += 'M' + (x + 1) + ' ' + (y + 1) + 'h1v1h-1z'; }); p.setAttribute('d', d); p.setAttribute('fill', '#000'); s.append(p); return s;
}
function accountView(me) {
  const npf = pwField('New password', () => me.username, () => { pw.querySelector('.go').disabled = !npf.ok(); });
  const pw = el('form', { onsubmit: async (e) => { e.preventDefault(); if (!npf.ok()) return; try { await api('POST', '/me/password', { password: pw.cur.value, new_password: npf.input.value }); pw.reset(); npf.update(); say('Password changed'); } catch (x) { say(x.message, true); } } },
    el('h2', { class: 'h3' }, 'Change password'), field('Current password', el('input', { type: 'password', name: 'cur', autocomplete: 'current-password' })), npf.node, el('button', { class: 'go', disabled: true }, 'Change password'));
  const box = el('div', {});
  const twofaBox = () => {
    if (me.totp_enabled) { const f = el('form', { onsubmit: async (e) => { e.preventDefault(); try { await api('POST', '/2fa/disable', { password: f.password.value, code: f.code.value }); me.totp_enabled = false; box.replaceChildren(twofaBox()); say('2FA disabled'); } catch (x) { say(x.message, true); } } },
      el('h2', { class: 'h3' }, 'Two-factor authentication: on'), field('Password', el('input', { type: 'password', name: 'password' })), field('Current code', el('input', { type: 'text', name: 'code', autocomplete: 'one-time-code' })), el('button', {}, 'Disable 2FA')); return f; }
    const f = el('form', { onsubmit: async (e) => { e.preventDefault(); try { const r = await api('POST', '/2fa/setup', { password: f.password.value });
        const g = el('form', { onsubmit: async (e2) => { e2.preventDefault(); try { const k = await api('POST', '/2fa/enable', { code: g.code.value }); me.totp_enabled = true; box.replaceChildren(el('div', { class: 'msg' }, el('h2', { class: 'h3' }, 'Recovery codes (shown once, store them safely)'), el('p', {}, 'Each code works once. If you lose your password, the Forgot password link on the sign-in page accepts one of these codes to set a new password.'), el('pre', {}, k.recovery_codes.join('\\n'))), twofaBox()); } catch (x) { say(x.message, true); } } },
          el('h2', { class: 'h3' }, 'Scan or enter the secret in your authenticator app'), qrSvg(r.qr), el('p', {}, 'Cannot scan? Enter this secret: ', el('code', {}, r.secret), ' ', el('button', { type: 'button', onclick: async (ev) => { try { await navigator.clipboard.writeText(r.secret); ev.target.textContent = 'Copied'; } catch { ev.target.textContent = 'Select and copy it'; } } }, 'Copy secret')), el('p', {}, el('a', { class: 'tall', href: r.otpauth }, 'Open in authenticator app on this device')), field('Code from the app', el('input', { type: 'text', name: 'code', autocomplete: 'one-time-code', inputmode: 'numeric' })), el('div', { class: 'actions' }, el('button', {}, 'Turn on 2FA'), el('button', { type: 'button', onclick: () => box.replaceChildren(twofaBox()) }, 'Cancel setup')));
        box.replaceChildren(g); } catch (x) { say(x.message, true); } } },
      el('h2', { class: 'h3' }, 'Two-factor authentication: off'), field('Password', el('input', { type: 'password', name: 'password' })), el('button', {}, 'Start setup')); return f;
  };
  box.append(twofaBox()); app.append(el('div', { class: 'cols2' }, el('p', {}, 'Signed in as ' + me.username + ' (' + me.role + ')'), pw, box));
}

function styleguide() {
  mode(false, 'Style guide');
  const row = (...k) => el('div', { class: 'row' }, ...k);
  const sec = (t, ...k) => [el('h2', {}, t), ...k];
  const box = el('div', { class: 'sg' }, ...sec('Buttons', row(el('button', { type: 'button' }, 'Default'), el('button', { class: 'primary', type: 'button' }, 'Primary'), el('button', { class: 'danger', type: 'button' }, 'Danger'), el('button', { type: 'button', disabled: true }, 'Disabled'))),
    ...sec('Type', el('h1', {}, 'Heading 1'), el('h2', {}, 'Heading 2'), el('h3', {}, 'Heading 3'), el('p', {}, 'Body text, 1rem.'), el('p', { class: 'mut' }, 'Muted text and hints.')),
    ...sec('Form', el('form', { class: 'cols', onsubmit: (e) => e.preventDefault() }, field('Text input', el('input', { type: 'text', value: 'Sample' })), field('Date', el('input', { type: 'date' })), field('Select', el('select', {}, el('option', {}, 'One'), el('option', {}, 'Two'))), field('Checkbox', el('input', { type: 'checkbox' })), field('Text area', el('textarea', {})), field('File upload', el('input', { type: 'file' })), el('div', { class: 'actions' }, el('button', {}, 'Save'), el('button', { type: 'button' }, 'Cancel')))),
    ...sec('Messages', el('div', { class: 'msg' }, 'Notice'), el('div', { class: 'msg err' }, 'Error')));
  app.replaceChildren(box);
}
const htmlEl = (h) => { const d = el('div', { class: 'markdown' }); d.innerHTML = h; return d; };
`;
