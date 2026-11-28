import { pwRules, COMMON } from './policy.js';
// Core: API client, shared dialogs and field kit, password field, Turnstile.
export default `'use strict';
const app = document.getElementById('app');
// Tables become one card per row on phones (CSS): label each cell from its column header and keep table semantics.
const labelTables = () => { app.querySelectorAll('table:not([data-lb])').forEach((t) => { t.dataset.lb = '1'; if (t.closest('.mned-content')) return; t.setAttribute('role', 'table'); const rows = [...t.querySelectorAll('tr')]; const heads = rows.length ? [...rows[0].children].map((h) => (h.textContent || '').trim()) : []; rows.forEach((r, i) => { r.setAttribute('role', 'row'); [...r.children].forEach((cell, j) => { if (i === 0 && cell.tagName === 'TH') { cell.setAttribute('role', 'columnheader'); return; } cell.setAttribute('role', 'cell'); if (!(cell.textContent || '').trim() && !cell.querySelector('button,a,input,select')) cell.dataset.empty = '1'; if (heads[j] && heads[j] !== 'Actions') cell.dataset.label = heads[j]; }); }); }); };
new MutationObserver(labelTables).observe(app, { childList: true, subtree: true });
const el = (t, a = {}, ...kids) => { const e = document.createElement(t); for (const [k, v] of Object.entries(a)) { if (k.startsWith('on')) e[k] = v; else if (v !== false && v !== null && v !== undefined) e.setAttribute(k, v === true ? '' : v); } for (const c of kids.flat()) e.append(c instanceof Node ? c : document.createTextNode(String(c))); return e; };
const api = async (method, path, body) => { clearSay(); const r = await fetch('/admin-api' + path, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined, credentials: 'same-origin' }); let j = {}; try { j = await r.json(); } catch {} if (!r.ok) { const e = new Error(j.message || ('Error ' + r.status)); e.status = r.status; throw e; } return j; };
let sayTimer = 0;
const say = (text, bad) => { const old = document.getElementById('msg'); if (old) old.remove(); clearTimeout(sayTimer); const m = el('div', { id: 'msg', 'data-bad': bad ? '1' : '', class: 'msg toast' + (bad ? ' err' : ''), role: bad ? 'alert' : 'status' }, text, el('button', { type: 'button', class: 'x', 'aria-label': 'Dismiss message', onclick: () => m.remove() }, 'Close')); document.body.append(m); if (!bad) sayTimer = setTimeout(() => m.remove(), 7000); };
const clearSay = () => { const o = document.getElementById('msg'); if (o) o.remove(); };
document.addEventListener('input', () => { const o = document.getElementById('msg'); if (o && o.dataset.bad) o.remove(); });
// Shared kit: named confirm dialog, link box with Copy, inline field errors.
const confirmBox = (title, body, okLabel, danger) => new Promise((res) => { const d = el('dialog', { class: 'dlg', 'aria-labelledby': 'dlg-t' }, el('h3', { id: 'dlg-t' }, title), body ? el('p', {}, body) : '', el('div', { class: 'actions' }, el('button', { type: 'button', class: danger ? 'danger' : '', onclick: () => { d.close('ok'); } }, okLabel || 'OK'), el('button', { type: 'button', onclick: () => d.close('no') }, 'Cancel'))); d.addEventListener('close', () => { d.remove(); res(d.returnValue === 'ok'); }); document.body.append(d); d.showModal(); });
const formBox = (title, fields, okLabel) => new Promise((res) => { const inputs = fields.map((f) => el('input', { type: 'text', value: f.value, name: f.name, autocomplete: 'off' })); const d = el('dialog', { class: 'dlg', 'aria-labelledby': 'dlg-t' }, el('h3', { id: 'dlg-t' }, title), el('form', { onsubmit: (e) => { e.preventDefault(); d.close('ok'); } }, fields.map((f, i) => field(f.label, inputs[i])), el('div', { class: 'actions' }, el('button', {}, okLabel || 'Save'), el('button', { type: 'button', onclick: () => d.close('no') }, 'Cancel')))); d.addEventListener('close', () => { d.remove(); res(d.returnValue === 'ok' ? inputs.map((i) => i.value) : null); }); document.body.append(d); d.showModal(); inputs[0].focus(); });
const linkBox = (label, link) => { const slot = document.getElementById('linkslot') || app.appendChild(el('div', { id: 'linkslot' })); const inp = el('input', { type: 'text', readonly: true, value: link, 'aria-label': label }); const cp = el('button', { type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(link); cp.textContent = 'Copied'; } catch { inp.select(); cp.textContent = 'Press Ctrl+C'; } } }, 'Copy link'); slot.replaceChildren(el('div', { class: 'linkbox', role: 'status' }, el('p', {}, label), el('div', { class: 'row' }, inp, cp))); setTimeout(() => { slot.scrollIntoView({ block: 'center' }); inp.focus(); inp.select(); }, 60); };
const fieldErr = (input, msg) => { const w = input.closest('div'); const old = w.querySelector('.ferr'); if (old) old.remove(); input.removeAttribute('aria-invalid'); if (!msg) return; input.setAttribute('aria-invalid', 'true'); const p = el('p', { class: 'ferr', role: 'alert' }, msg); input.after(p); input.setAttribute('aria-describedby', (p.id = 'e' + Math.random().toString(36).slice(2, 8))); };
const slugify = (t) => String(t).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
const field = (label, input) => el('div', {}, el('label', {}, label, input));
const txt = (name, v, type = 'text') => el('input', { type, name, value: v ?? '' });
const area = (name, v) => { const t = el('textarea', { name }); t.value = v ?? ''; return t; };
const chk = (name, v) => { const c = el('input', { type: 'checkbox', name }); c.checked = !!v; return c; };
const sel = (name, opts, v) => { const s = el('select', { name }, opts.map(([val, lab]) => el('option', { value: val }, lab))); s.value = v ?? ''; return s; };
const val = (f, n) => { const x = f.elements[n]; return x.type === 'checkbox' ? x.checked : (x.value === '' ? null : x.value); };
const pwRules = ${pwRules.toString()};
const COMMON = ${JSON.stringify(COMMON)};
const sha1 = async (t) => [...new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(t)))].map((x) => x.toString(16).padStart(2, '0')).join('').toUpperCase();
const breachCache = {};
async function breached(pw) {
  const h = await sha1(pw); const p = h.slice(0, 5), suf = h.slice(5);
  if (!(p in breachCache)) { try { const r = await fetch('/admin-api/pw-range/' + p, { credentials: 'same-origin' }); const j = await r.json(); breachCache[p] = r.ok && !j.unavailable ? j.lines : null; } catch { breachCache[p] = null; } }
  const L = breachCache[p]; if (L === null) return null;
  for (const l of L) { const i = l.indexOf(':'); if (l.slice(0, i) === suf) return Number(l.slice(i + 1)) > 0; } return false;
}
// New-password field: show/hide, live rule checklist, strength meter and breach check. pw.ok() is true only when every rule passes.
const rs_ = (li, v) => { li.dataset.ok = v; const s = li.querySelector('.sr'); if (s) s.textContent = v === '1' ? ' (met)' : v === '0' ? ' (not met)' : ''; };
function pwField(label, getUser, onState) {
  const input = el('input', { type: 'password', name: 'password', autocomplete: 'new-password', 'aria-describedby': 'pw-rules', maxlength: '128' });
  const tog = el('button', { type: 'button', class: 'pwtog', 'aria-pressed': 'false', onclick: () => { const show = input.type === 'password'; input.type = show ? 'text' : 'password'; tog.textContent = show ? 'Hide' : 'Show'; tog.setAttribute('aria-pressed', String(show)); } }, 'Show');
  const meter = el('div', { class: 'meter', 'data-level': '0' }, el('span'), el('span'), el('span'), el('span'), el('span'));
  const mtxt = el('span', { class: 'mtxt' }, 'Strength: enter a password');
  const list = el('ul', { id: 'pw-rules', class: 'rules' });
  const brRow = el('li', { class: 'rule', 'data-ok': '' }, el('i', { 'aria-hidden': 'true' }), el('span', {}, 'Not found in known data breaches'), el('span', { class: 'sr' }));
  let br = null, seq = 0; const self = { input, node: null, ok: () => false };
  const rowsEls = {};
  for (const r of pwRules('', '', COMMON)) { const li = el('li', { class: 'rule', 'data-ok': '' }, el('i', { 'aria-hidden': 'true' }), el('span', {}, r.label), el('span', { class: 'sr' })); rowsEls[r.id] = li; list.append(li); }
  list.append(brRow);
  const update = async () => {
    const pw = input.value; const rs = pwRules(pw, getUser(), COMMON); const my = ++seq;
    for (const r of rs) rs_(rowsEls[r.id], pw ? (r.ok ? '1' : '0') : '');
    const all = rs.every((r) => r.ok); const met = rs.filter((r) => r.ok).length;
    let lvl = 0; if (pw) { lvl = Math.max(1, Math.min(4, Math.floor(met / 2))); if (all && pw.length >= 16) lvl = 5; else if (all) lvl = 4; if (!all && lvl > 3) lvl = 3; }
    meter.dataset.level = String(lvl); mtxt.textContent = 'Strength: ' + (pw ? ['', 'very weak', 'weak', 'fair', 'good', 'strong'][lvl] : 'enter a password');
    br = null; rs_(brRow, ''); brRow.lastChild.textContent = 'Not found in known data breaches';
    if (all) { brRow.lastChild.textContent = 'Checking known data breaches...'; const b = await breached(pw); if (my !== seq) return; br = b; if (b === true) { rs_(brRow, '0'); brRow.lastChild.textContent = 'This password appears in known data breaches. Choose another.'; } else if (b === false) { rs_(brRow, '1'); brRow.lastChild.textContent = 'Not found in known data breaches'; } else { rs_(brRow, '2'); brRow.lastChild.textContent = 'Breach check unavailable right now, the other rules still apply'; } }
    self.good = all && br !== true && pw.length > 0; if (onState) onState(self.good);
  };
  input.addEventListener('input', update); self.update = update; self.ok = () => !!self.good;
  self.node = el('div', { class: 'pwf' }, el('label', {}, label, el('span', { class: 'pwrow' }, input, tog)), meter, mtxt, list);
  return self;
}
let ME = {};
const mode = (auth, t) => { document.body.className = auth ? 'auth' : ''; document.getElementById('ttl').textContent = t; };
const nav = (active) => { const tabs = ['people', 'solutions']; if (ME.role === 'admin') tabs.push('categories', 'users', 'invitations', 'audit', 'birthdays'); tabs.push('account');
  const n = el('nav', { 'aria-label': 'Admin sections' }, tabs.map((t) => el('button', { onclick: () => show(t), 'aria-current': t === active ? 'page' : null }, t[0].toUpperCase() + t.slice(1))), el('button', { onclick: async () => { await api('POST', '/logout', {}); login(); } }, 'Log out'));
  setTimeout(() => { const a = n.querySelector('[aria-current=page]'); if (a && n.scrollWidth > n.clientWidth) n.scrollTo({ left: Math.max(0, a.offsetLeft - 24) }); }, 0);
  return n; };
let TS = null;
function loadTurnstile(site, box) {
`;
