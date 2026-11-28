// Solutions: list, diff, image upload, tags, revisions, editor form.
export default `function lineDiff(a, b) {
  const NL = String.fromCharCode(10); const norm = (t) => (t || '').split(NL).map((l) => l.trim().replace(/[ \t]+/g, ' ')).map((l) => (/^[|: -]+$/.test(l) && l.includes('-') ? '|---|' : l.replace(/ ?[|] ?/g, '|'))).filter((l) => l !== '');
  const A = norm(a), B = norm(b); const n = A.length, m = B.length;
  const L = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const left = [], right = []; let i = 0, j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && A[i] === B[j]) { left.push({ t: A[i], k: '' }); right.push({ t: B[j], k: '' }); i++; j++; }
    else if (j < m && (i >= n || L[i][j + 1] >= L[i + 1][j])) { left.push({ t: '', k: 'pad' }); right.push({ t: B[j], k: 'add' }); j++; }
    else { left.push({ t: A[i], k: 'del' }); right.push({ t: '', k: 'pad' }); i++; }
  }
  return { left, right, changed: left.some((x) => x.k) || right.some((x) => x.k) };
}
function diffView(title, oldV, curV) {
  const FIELDS = [['title', 'Title'], ['slug', 'Slug'], ['edition', 'Edition'], ['versions', 'Versions'], ['last_verified_on', 'Last verified'], ['symptoms', 'Symptoms'], ['cause', 'Cause'], ['fix', 'Fix'], ['article', 'Article'], ['meta_description', 'Meta description'], ['social_image', 'Social image'], ['is_published', 'Published'], ['tags', 'Tags']];
  const wrap = el('div', { class: 'diff' }, el('div', { class: 'diffhead' }, el('strong', {}, title)));
  let any = false;
  for (const [k, lab] of FIELDS) {
    const norm = (v) => (k === 'tags' ? (v || []).join(', ') : k === 'is_published' ? (v ? 'yes' : 'no') : v == null ? '' : String(v));
    const d = lineDiff(norm(oldV[k]), norm(curV[k])); if (!d.changed) continue; any = true;
    const col = (rows) => el('div', { class: 'dcol' }, rows.map((r) => el('div', { class: 'dl ' + r.k }, r.t || String.fromCharCode(160))));
    wrap.append(el('div', { class: 'dfield' }, el('div', { class: 'dname' }, lab), el('div', { class: 'dcols' }, el('div', {}, el('div', { class: 'dh' }, 'This version'), col(d.left)), el('div', {}, el('div', { class: 'dh' }, 'Current editor'), col(d.right)))));
  }
  if (!any) wrap.append(el('p', { class: 'mut' }, 'No differences from the current editor content.'));
  return wrap;
}
function filterBox(tbl, ph) {
  const i = el('input', { type: 'search', placeholder: ph, 'aria-label': ph, class: 'fbox' });
  const note = el('span', { class: 'fnote', role: 'status' });
  i.oninput = () => { const q = i.value.trim().toLowerCase(); let n = 0, tot = 0; for (const r of tbl.querySelectorAll('tr')) { if (r.querySelector('th')) continue; tot++; const hit = !q || r.textContent.toLowerCase().includes(q); r.hidden = !hit; if (hit) n++; } note.textContent = q ? (n ? n + ' of ' + tot + ' shown' : 'No results') : ''; };
  return el('div', { class: 'fwrap' }, i, note);
}
function solList(rows) {
  const tbl = el('table', {}, el('tr', {}, ['ID', 'Title', 'Edition', 'Published', 'Actions'].map((h) => el('th', {}, h === 'Actions' ? el('span', { class: 'sr' }, h) : h))),
    rows.map((s) => el('tr', {}, el('td', {}, s.id), el('td', { class: 'cut' }, s.title + ' ' + s.slug), el('td', {}, s.edition), el('td', {}, el('span', { class: 'badge', 'data-on': s.is_published ? '1' : '0' }, s.is_published ? 'Published' : 'Draft')), el('td', {}, el('button', { 'aria-label': 'Edit ' + s.title, onclick: async () => { try { const d = await api('GET', '/solutions/' + s.id); solForm(d.data); } catch (x) { say(x.message, true); } } }, 'Edit')))));
  for (const r of tbl.querySelectorAll('tr')) { const td = r.children[1]; if (td && td.tagName === 'TD') { const sl = td.textContent; td.textContent = sl.slice(0, sl.lastIndexOf(' ')); td.dataset.s = sl; } }
  const box = filterBox(tbl, 'Search solutions by title or slug');
  const old = tbl.querySelectorAll('tr'); box.firstChild.addEventListener('input', () => { const q = box.firstChild.value.trim().toLowerCase(); let n = 0, tot = 0; for (const r of old) { if (r.querySelector('th')) continue; tot++; const hit = !q || (r.children[1].dataset.s + ' ' + r.children[2].textContent).toLowerCase().includes(q); r.hidden = !hit; if (hit) n++; } box.lastChild.textContent = q ? n + ' of ' + tot + ' shown' : ''; });
  app.append(el('button', { class: 'primary', onclick: () => solForm(null) }, 'Add solution'), box, tbl);
}
const upImage = async (file) => {
  let blob = file;
  if (file.type !== 'image/gif') {
    const bmp = await createImageBitmap(file); const sc = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * sc); cv.height = Math.round(bmp.height * sc);
    const g = cv.getContext('2d'); if (file.type !== 'image/png') { g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); } g.drawImage(bmp, 0, 0, cv.width, cv.height);
    const png = file.type === 'image/png';
    blob = await new Promise((r) => cv.toBlob(r, png ? 'image/png' : 'image/jpeg', 0.85));
    for (let q = 0.75; blob.size > 650000 && q > 0.3; q -= 0.15) blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', q));
  }
  if (blob.size > 700000) throw new Error('That image is still over 700 KB after resizing. Use a smaller one.');
  const r = await fetch('/admin-api/images', { method: 'POST', headers: { 'content-type': blob.type }, body: blob, credentials: 'same-origin' });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.message || 'Upload failed');
  return { url: j.url, alt: '' };
};
function tagField(initial, known) {
  let tags = [...(initial || [])]; const wrap = el('div', { class: 'tags' }); const list = el('span', { class: 'chips' });
  const inp = el('input', { type: 'text', list: 'tag-list', placeholder: 'Add a tag, press Enter', 'aria-label': 'Add tag', maxlength: '40' });
  const dl = el('datalist', { id: 'tag-list' }, known.map((k) => el('option', { value: k })));
  const draw = () => list.replaceChildren(...tags.map((t, i) => el('span', { class: 'chip' }, t, el('button', { type: 'button', 'aria-label': 'Remove tag ' + t, onclick: () => { tags.splice(i, 1); draw(); wrap.dispatchEvent(new Event('change', { bubbles: true })); } }, '×'))));
  const add = () => { const v = inp.value.trim().replace(/[,]+$/, ''); if (v && !tags.some((t) => t.toLowerCase() === v.toLowerCase())) { tags.push(v); draw(); wrap.dispatchEvent(new Event('change', { bubbles: true })); } inp.value = ''; };
  inp.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(); } }; inp.onblur = add;
  draw(); wrap.append(list, inp, dl); wrap.get = () => { add(); return tags; }; return wrap;
}
async function revPanel(s, apply, cur) {
  const box = el('div', { class: 'revs' }); const dv = el('div', {});
  try {
    const d = await api('GET', '/solutions/' + s.id + '/revisions');
    if (!d.data.length) box.append(el('p', { class: 'mut' }, 'No earlier versions yet. One is kept every time you save.'));
    for (const r of d.data) {
      const when = new Date(r.ts * 1000).toLocaleString();
      box.append(el('div', { class: 'rev' }, el('span', {}, when + ' by ' + (r.username || 'unknown')), el('span', {},
        el('button', { type: 'button', onclick: async () => { try { const v = (await api('GET', '/solutions/' + s.id + '/revisions/' + r.id)).data; apply(v, when, r.id); } catch (x) { say(x.message, true); } } }, 'Load into editor'), el('button', { type: 'button', onclick: async () => { try { const v = (await api('GET', '/solutions/' + s.id + '/revisions/' + r.id)).data; dv.replaceChildren(diffView('Changes: version of ' + when + ' vs current editor', v, cur())); dv.scrollIntoView({ block: 'nearest' }); } catch (x) { say(x.message, true); } } }, 'Compare'))));
    }
  } catch (x) { box.append(el('p', { class: 'err' }, x.message)); }
  box.append(dv);
  return box;
}
async function solForm(s) {
  const known = (await api('GET', '/tags').catch(() => ({ data: [] }))).data;
  const key = 'mn-draft:' + (s ? s.id : 'new'); let dirty = false, base = s?.updated_at;
  const eds = {}; const hosts = {};
  const mkEd = (n, label, hint) => { const h = el('div', {}); hosts[n] = h; return el('div', { class: 'edwrap' }, el('div', { class: 'edlabel' }, label, hint ? el('small', {}, hint) : ''), h); };
  const tagsF = tagField(s?.tags, known); let social = s?.social_image || null;
  const socImg = el('img', { alt: '', class: 'socimg' }); const socNote = el('span', { class: 'mut' });
  const showSoc = () => { socImg.hidden = !social; if (social) socImg.src = social; socNote.textContent = social ? '' : 'No social image: link previews use the site default.'; };
  const socUp = el('button', { type: 'button', onclick: () => { const i = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp' }); i.onchange = async () => { try { const r = await upImage(i.files[0]); social = r.url; showSoc(); setDirty(); } catch (x) { say(x.message, true); } }; i.click(); } }, 'Upload social image');
  const socRm = el('button', { type: 'button', onclick: () => { social = null; showSoc(); setDirty(); } }, 'Remove');
  const pvBox = el('div', { class: 'pv', hidden: true });
  const state = () => { const b = {}; for (const n of ['title', 'slug', 'edition', 'versions', 'last_verified_on']) b[n] = val(f, n); b.is_published = val(f, 'is_published'); for (const n of ['symptoms', 'cause', 'fix', 'article']) b[n] = eds[n] ? (eds[n].getMarkdown().trim() || null) : null; b.tags = tagsF.get(); b.meta_description = val(f, 'meta_description'); b.social_image = social || null; return b; };
  const draftBar = el('div', { class: 'draftbar', role: 'status' });
  const stat = el('span', { class: 'savestat', role: 'status' });
  const setDirty = () => { dirty = true; stat.textContent = 'Unsaved changes'; };
  const save = async (e) => { e.preventDefault(); busy(true); try { await saveInner(e); } finally { busy(false); } };
  const busy = (on) => { saveBtn.disabled = on; pubBtn.disabled = on; saveBtn.textContent = on ? 'Saving...' : (live ? 'Save changes' : 'Save draft'); };
  const saveInner = async (e) => {
 const b = state(); let bad = null; for (const [n, m] of [['title', 'Enter a title.'], ['slug', 'Enter a slug (lowercase letters, numbers and dashes).']]) { fieldErr(f.elements[n], b[n] ? '' : m); if (!b[n] && !bad) bad = f.elements[n]; } if (b.slug && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(b.slug)) { fieldErr(f.elements.slug, 'Use lowercase letters, numbers and single dashes.'); bad = bad || f.elements.slug; } if (bad) { bad.focus(); return say('Fix the marked fields before saving.', true); } if (!b.fix) return say('The Fix section is required.', true);
    try { if (s) { b.base_updated_at = base; const r = await api('PUT', '/solutions/' + s.id, b); base = r.updated_at; } else await api('POST', '/solutions', b);
      dirty = false; localStorage.removeItem(key); window.onbeforeunload = null; await show('solutions'); say(b.is_published ? 'Saved and published' : 'Saved as draft'); }
    catch (x) { if (x.status === 409 && (await confirmBox('Someone else saved this solution', x.message + ' Overwrite their changes?', 'Overwrite', true))) { b.force = true; try { const r = await api('PUT', '/solutions/' + s.id, b); base = r.updated_at; dirty = false; localStorage.removeItem(key); window.onbeforeunload = null; await show('solutions'); say('Saved'); } catch (y) { say(y.message, true); } } else say(x.message, true); }
  };
  // Publishing is an explicit action: the status badge shows what is saved, and only the Publish / Unpublish button changes it.
  const pubChk = chk('is_published', s?.is_published); pubChk.hidden = true;
  const badge = el('span', { class: 'badge', 'data-on': s?.is_published ? '1' : '0' }, s?.is_published ? 'Published' : 'Draft');
  const go = (v) => () => { pubChk.checked = v; f.requestSubmit(); };
  const live = !!s?.is_published;
  const saveBtn = el('button', { type: 'button', class: live ? 'primary' : '', onclick: go(live) }, live ? 'Save changes' : 'Save draft');
  const pubBtn = el('button', { type: 'button', class: live ? '' : 'primary', onclick: go(!live) }, live ? 'Unpublish' : 'Publish');
  const f = el('form', { class: 'wide', onsubmit: save, oninput: setDirty, onchange: setDirty },
    el('h2', {}, s ? 'Edit solution' : 'New solution'), draftBar,
    el('div', { class: 'grid2' }, field('Title (required)', txt('title', s?.title)), field('Slug (required, lowercase, dashes)', txt('slug', s?.slug)), field('Edition', sel('edition', [['both', 'both'], ['java', 'java'], ['bedrock', 'bedrock']], s?.edition ?? 'both')), field('Versions', txt('versions', s?.versions)), field('Last verified', txt('last_verified_on', s?.last_verified_on, 'date'))),
    el('div', {}, el('label', {}, 'Tags'), tagsF),
    mkEd('symptoms', 'Symptoms'), mkEd('cause', 'Cause'), mkEd('fix', 'Fix', 'Required'), mkEd('article', 'Article', 'Optional free-form body with images, shown below the sections'),
    el('details', { class: 'seo', open: !!(s?.meta_description || s?.social_image) }, el('summary', {}, 'Search and link preview (optional)'),
      el('label', {}, 'Meta description (up to 300 characters, used for search results and link previews)', el('textarea', { name: 'meta_description', maxlength: '300', rows: '3' }, s?.meta_description ?? '')), el('div', { class: 'mut cnt', id: 'mdcnt' }, ''),
      el('div', { class: 'edlabel' }, 'Social image (shown when the page is shared)'), el('div', { class: 'socrow' }, socImg, socUp, socRm, socNote)),
    pubChk,
    el('div', { class: 'actions sec' }, el('button', { type: 'button', onclick: () => preview() }, 'Preview as published'), el('button', { type: 'button', onclick: async () => { if (dirty && !(await confirmBox('Discard your changes?', 'You changed this solution and have not saved. A draft copy stays in this browser.', 'Discard changes', true))) return; dirty = false; window.onbeforeunload = null; show('solutions'); } }, 'Cancel'), s ? el('button', { type: 'button', class: 'danger', onclick: async () => { if (!(await confirmBox('Delete "' + (s.title || 'this solution') + '"?', 'Its version history is deleted too.', 'Delete solution', true))) return; try { await api('DELETE', '/solutions/' + s.id, {}); dirty = false; window.onbeforeunload = null; await show('solutions'); say('Deleted'); } catch (x) { say(x.message, true); } } }, 'Delete') : ''),
    el('div', { class: 'actions bar' }, el('span', { class: 'pubstate' }, el('span', { class: 'stlab' }, 'Status '), badge), saveBtn, pubBtn, stat));
  app.replaceChildren(nav('solutions'), f, pvBox);
  const mcnt = () => { f.elements.meta_description.value.length; document.getElementById('mdcnt').textContent = f.elements.meta_description.value.length + ' / 300'; };
  f.elements.meta_description.addEventListener('input', mcnt); mcnt(); showSoc();
  if (!s) { let touched = false; f.elements.slug.addEventListener('input', () => { touched = true; }); f.elements.title.addEventListener('input', () => { if (!touched) f.elements.slug.value = slugify(f.elements.title.value); }); }
  const preview = async () => {
    const b = state(); pvBox.hidden = false; pvBox.replaceChildren(el('p', { class: 'mut' }, 'Rendering...'));
    try {
      const r = await api('POST', '/preview', { symptoms: b.symptoms, cause: b.cause, fix: b.fix, article: b.article });
      const sec = (t, h) => (h ? el('section', {}, el('h2', { class: 'pvh' }, t), htmlEl(h)) : '');
      pvBox.replaceChildren(el('div', { class: 'pvbar' }, el('strong', {}, 'Preview as published'), el('span', { class: 'mut' }, ' Same renderer as the public page. Not saved.'), el('button', { type: 'button', onclick: () => { pvBox.hidden = true; } }, 'Close preview')),
        el('article', { class: 'pvcard' }, el('h1', { class: 'pvt' }, b.title || 'Untitled'), el('div', { class: 'pvmeta' }, [b.edition, b.versions, ...(b.tags || []).map((t) => '#' + t)].filter(Boolean).join('  |  ')),
          sec('Symptoms', r.html.symptoms), sec('Cause', r.html.cause), sec('Fix', r.html.fix), sec('Details', r.html.article),
          b.meta_description ? el('p', { class: 'mut pvseo' }, 'Search/link description: ' + b.meta_description) : ''));
      pvBox.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (x) { pvBox.replaceChildren(el('p', { class: 'err' }, x.message)); }
  };
  const draft = (() => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } })();
  const init = {}; for (const n of ['symptoms', 'cause', 'fix', 'article']) init[n] = s?.[n] ?? '';
  for (const [n, lab] of [['symptoms', 'Symptoms'], ['cause', 'Cause'], ['fix', 'Fix'], ['article', 'Article']]) eds[n] = MNEditor.create(hosts[n], { markdown: init[n], label: lab, placeholder: n === 'article' ? 'Write the article. Paste or drop images here.' : '', uploadImage: upImage, onChange: setDirty });
  window.onbeforeunload = (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
  f.addEventListener('keydown', (e) => { if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('dialog[open]')) return; const cb = [...f.querySelectorAll('.actions.sec button')].find((x) => x.textContent === 'Cancel'); if (cb) { e.preventDefault(); cb.click(); } });
  const fill = (v) => { for (const n of ['title', 'slug', 'edition', 'versions', 'last_verified_on']) if (f.elements[n]) f.elements[n].value = v[n] ?? ''; f.elements.is_published.checked = !!v.is_published; f.elements.meta_description.value = v.meta_description ?? ''; social = v.social_image || null; showSoc(); mcnt(); for (const n of ['symptoms', 'cause', 'fix', 'article']) eds[n].setMarkdown(v[n] ?? ''); tagsF.replaceWith(tagsF2 = tagField(v.tags, known)); setDirty(); };
  let tagsF2;
  if (draft && draft.data && JSON.stringify(draft.data) !== JSON.stringify(state())) {
    draftBar.append(el('span', {}, 'An unsaved draft from ' + new Date(draft.at).toLocaleString() + ' was found. '), el('button', { type: 'button', onclick: () => { fill(draft.data); draftBar.replaceChildren(); } }, 'Restore draft'), el('button', { type: 'button', onclick: () => { localStorage.removeItem(key); draftBar.replaceChildren(); } }, 'Discard draft'));
  }
  setInterval(() => { if (!document.body.contains(f)) return; if (dirty) { try { localStorage.setItem(key, JSON.stringify({ at: Date.now(), data: state() })); stat.textContent = 'Unsaved changes, draft kept in this browser at ' + new Date().toLocaleTimeString(); } catch {} } }, 4000);
  if (s) { const det = el('details', { class: 'revwrap' }, el('summary', {}, 'Version history')); det.addEventListener('toggle', async () => { if (det.open) det.replaceChildren(det.firstChild, await revPanel(s, (v, when) => { fill(v); say('Loaded the version from ' + when + ' into the editor. Save to make it current.'); }, state)); }); f.append(det); }
}

const hm = location.hash.match(/^#invite=([0-9a-f]+)$/i);
const hr = location.hash.match(/^#reset=([0-9a-f]+)$/i);
if (hr) resetPage(hr[1]); else if (hm) accept(hm[1]); else api('GET', '/me').then((m) => { if (m.anonymous) return login(); ME = m; if (location.hash === '#styleguide') styleguide(); else { const t = location.hash.slice(1); show(TABS().includes(t) ? t : 'people'); } }).catch(() => login());
`;
