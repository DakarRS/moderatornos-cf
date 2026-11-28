// Birthdays tab (admin only). Uses the shared kit helpers from adminui.js: el, field, txt, sel, api, say, show, app, nav.
export const BIRTHDAYS_JS = `
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
function bdForm(b, onDone) {
  b = b || {};
  const f = el('form', { class: 'cols', onsubmit: async (e) => { e.preventDefault(); const body = { name: f.name.value, country: f.country.value, day: f.day.value, month: f.month.value, year: f.year.value };
    try { if (b.id) await api('PUT', '/birthdays/' + b.id, body); else await api('POST', '/birthdays', body); await show('birthdays'); say(b.id ? 'Saved' : 'Added'); } catch (x) { say(x.message, true); } } },
    field('Name', txt('name', b.name)), field('Country', txt('country', b.country)),
    field('Month', sel('month', [['', 'Unknown']].concat(MONTHS.map((m, i) => [String(i + 1), m])), b.month ? String(b.month) : '')),
    field('Day', txt('day', b.day, 'number')),
    field('Year (private, never shown publicly)', txt('year', b.year, 'number')),
    el('div', { class: 'actions bar' }, el('button', {}, b.id ? 'Save changes' : 'Add birthday'), b.id ? el('button', { type: 'button', onclick: () => show('birthdays') }, 'Cancel') : ''));
  f.day.min = 1; f.day.max = 31; f.year.min = 1900;
  return f;
}
function birthdayList(rows) {
  const miss = (r) => !r.day || !r.month;
  const note = el('p', { class: 'mut' }, 'Admin only. Not shown on the public site. The public view, when published, shows day and month only. Years are kept here for you and never leave the admin.');
  const tbl = el('table', {}, el('tr', {}, ['Name', 'Country', 'Date', 'Year (private)', 'Linked person', 'Actions'].map((h) => el('th', {}, h === 'Actions' ? el('span', { class: 'sr' }, h) : h))),
    rows.map((r) => el('tr', {}, el('td', {}, r.name), el('td', {}, r.country || ''), el('td', {}, miss(r) ? el('span', { class: 'badge' }, 'Incomplete') : (r.day + ' ' + MONTHS[r.month - 1]), miss(r) && (r.day || r.month) ? ' ' + (r.day || '') + ' ' + (r.month ? MONTHS[r.month - 1] : '') : ''),
      el('td', {}, r.year || ''), el('td', {}, r.person_name || ''),
      el('td', {}, el('button', { 'aria-label': 'Edit birthday of ' + r.name, onclick: () => { app.replaceChildren(nav('birthdays'), el('h2', { class: 'h3' }, 'Edit birthday'), bdForm(r)); } }, 'Edit'),
        el('button', { class: 'danger', 'aria-label': 'Delete birthday of ' + r.name, onclick: async () => { if (!(await confirmBox('Delete the birthday of ' + r.name + '?', 'This removes the saved date and year.', 'Delete birthday', true))) return; try { await api('DELETE', '/birthdays/' + r.id, {}); await show('birthdays'); say('Birthday deleted'); } catch (x) { say(x.message, true); } } }, 'Delete')))));
  app.append(note, filterBox(tbl, 'Search birthdays by name or country'), tbl, el('h2', { class: 'h3' }, 'Add birthday'), bdForm());
}
`;
