import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import { Table, TableRow, TableCell, TableHeader } from '@tiptap/extension-table';
import Placeholder from '@tiptap/extension-placeholder';
import { Markdown } from '@tiptap/markdown';
import { Node } from '@tiptap/core';
const YouTube = Node.create({
  name: 'youtube', group: 'block', atom: true, selectable: true, draggable: true,
  addAttributes() { return { id: { default: '' } }; },
  parseHTML() { return [{ tag: 'div[data-youtube]', getAttrs: (el) => ({ id: el.getAttribute('data-youtube') }) }]; },
  renderHTML({ node }) { return ['div', { 'data-youtube': node.attrs.id, class: 'mned-video', contenteditable: 'false' }, 'YouTube video ' + node.attrs.id + ' (shown on the page, not here)']; },
  markdownTokenizer: { name: 'youtube', level: 'block', start: (src) => src.indexOf('{{youtube:'), tokenize: (src) => { const m = /^\{\{youtube:([A-Za-z0-9_-]{11})\}\}[ \t]*(?:\n|$)/.exec(src); return m ? { type: 'youtube', raw: m[0], id: m[1] } : undefined; } },
  parseMarkdown: (token) => ({ type: 'youtube', attrs: { id: token.id } }),
  renderMarkdown: (node) => '{{youtube:' + node.attrs.id + '}}\n\n',
});
const ytId = (u) => { u = String(u).trim(); if (/^[A-Za-z0-9_-]{11}$/.test(u)) return u; try { const x = new URL(u); const h = x.hostname.replace(/^www\.|^m\./, ''); let id = null; if (h === 'youtu.be') id = x.pathname.slice(1).split('/')[0]; else if (h === 'youtube.com' || h === 'youtube-nocookie.com') { id = x.searchParams.get('v'); if (!id) { const m = /^\/(?:embed|shorts|live)\/([^/]+)/.exec(x.pathname); id = m && m[1]; } } return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null; } catch { return null; } };
const imgFrag = (src) => { const i = src.indexOf('#'); const o = { s: 'f', a: 'c' }; if (i >= 0) for (const p of src.slice(i + 1).split('&')) { const [k, v] = p.split('='); if (k in o) o[k] = v; } return { base: i >= 0 ? src.slice(0, i) : src, ...o }; };

const nm = (text, title) => (String(title).toLowerCase().startsWith(String(text).trim().toLowerCase()) ? title : String(text).trim() + ': ' + title);
const h = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (k.startsWith('on')) e[k] = v; else if (v != null && v !== false) e.setAttribute(k, v); } for (const c of kids.flat()) e.append(c instanceof globalThis.Node ? c : document.createTextNode(String(c))); return e; };
const askBox = (title, label, value, okLabel) => new Promise((res) => { const inp = h('input', { type: 'text', autocomplete: 'off' }); inp.value = value || '';
  const d = h('dialog', { class: 'dlg', 'aria-label': title }, h('h3', {}, title), h('form', { onsubmit: (e) => { e.preventDefault(); d.close('ok'); } }, h('div', {}, h('label', {}, label, inp)), h('div', { class: 'actions' }, h('button', {}, okLabel || 'OK'), h('button', { type: 'button', onclick: () => d.close('no') }, 'Cancel'))));
  d.addEventListener('close', () => { d.remove(); res(d.returnValue === 'ok' ? inp.value : null); }); document.body.append(d); d.showModal(); inp.focus(); inp.select(); });
const noteBox = (text) => { const d = h('dialog', { class: 'dlg', role: 'alertdialog', 'aria-label': 'Notice' }, h('p', {}, text), h('div', { class: 'actions' }, h('button', { onclick: () => d.close() }, 'OK'))); d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal(); };
const ICON = { undo: '↶', redo: '↷' };
function mk(tag, attrs = {}, ...kids) { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (k === 'onclick') e.onclick = v; else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v); } for (const c of kids.flat()) e.append(c instanceof Node ? c : document.createTextNode(String(c))); return e; }

function create(root, opts = {}) {
  const { markdown = '', placeholder = '', onChange = () => {}, uploadImage, label = '' } = opts;
  root.classList.add('mned');
  const bar = mk('div', { class: 'mned-bar', role: 'toolbar', 'aria-label': 'Formatting ' + label });
  const area = mk('div', { class: 'mned-area' });
  const src = mk('textarea', { class: 'mned-src', hidden: true, 'aria-label': 'Markdown source ' + label, spellcheck: 'false' });
  root.append(bar, area, src);
  let sourceMode = false;
  const editor = new Editor({
    element: area,
    extensions: [
      StarterKit.configure({ link: { openOnClick: false, autolink: true, HTMLAttributes: { rel: 'noopener noreferrer nofollow', target: null } } }),
      Image.configure({ inline: false, allowBase64: false }),
      Table.configure({ resizable: false }), TableRow, TableHeader, TableCell,
      Placeholder.configure({ placeholder }),
      Markdown, YouTube,
    ],
    content: markdown, contentType: 'markdown',
    editorProps: { attributes: { class: 'mned-content markdown', 'aria-label': label || 'Editor', role: 'textbox', 'aria-multiline': 'true' },
      handlePaste: (view, ev) => { const f = [...(ev.clipboardData?.files ?? [])].find((x) => x.type.startsWith('image/')); if (f && uploadImage) { ev.preventDefault(); insertImage(f); return true; } return false; },
      handleDrop: (view, ev) => { const f = [...(ev.dataTransfer?.files ?? [])].find((x) => x.type.startsWith('image/')); if (f && uploadImage) { ev.preventDefault(); insertImage(f); return true; } return false; } },
    onUpdate: () => onChange(),
    onSelectionUpdate: () => refresh(), onTransaction: () => refresh(),
  });
  async function insertImage(file) {
    if (!uploadImage) return;
    const note = mk('div', { class: 'mned-note', role: 'status' }, 'Uploading image...'); root.append(note);
    try { const { url, alt } = await uploadImage(file); const a = (await askBox('Image description', 'Describe the image for screen readers (alt text)', alt || '', 'Insert image')) ?? ''; editor.chain().focus().setImage({ src: url, alt: a }).run(); }
    catch (e) { noteBox(e.message || 'Image upload failed'); } finally { note.remove(); }
  }
  const btns = [];
  const B = (text, title, run, active, extra = {}) => { const b = mk('button', { type: 'button', title, 'aria-label': nm(text, title), class: 'mned-b' + (extra.wide ? ' wide' : ''), onclick: (e) => { e.preventDefault(); run(); } }, text); b.dataset.active = ''; btns.push([b, active]); bar.append(b); return b; };
  const sep = () => bar.append(mk('span', { class: 'mned-sep', 'aria-hidden': 'true' }));
  const c = () => editor.chain().focus();
  B('H2', 'Heading 2', () => c().toggleHeading({ level: 2 }).run(), () => editor.isActive('heading', { level: 2 }));
  B('H3', 'Heading 3', () => c().toggleHeading({ level: 3 }).run(), () => editor.isActive('heading', { level: 3 }));
  B('B', 'Bold', () => c().toggleBold().run(), () => editor.isActive('bold')).style.fontWeight = '700';
  B('I', 'Italic', () => c().toggleItalic().run(), () => editor.isActive('italic')).style.fontStyle = 'italic';
  B('S', 'Strikethrough', () => c().toggleStrike().run(), () => editor.isActive('strike')).style.textDecoration = 'line-through';
  B('</>', 'Inline code', () => c().toggleCode().run(), () => editor.isActive('code'));
  sep();
  B('• List', 'Bulleted list', () => c().toggleBulletList().run(), () => editor.isActive('bulletList'), { wide: true });
  B('1. List', 'Numbered list', () => c().toggleOrderedList().run(), () => editor.isActive('orderedList'), { wide: true });
  B('Quote', 'Quote', () => c().toggleBlockquote().run(), () => editor.isActive('blockquote'), { wide: true });
  B('Code block', 'Code block', () => c().toggleCodeBlock().run(), () => editor.isActive('codeBlock'), { wide: true });
  B('Rule', 'Horizontal rule', () => c().setHorizontalRule().run(), () => false, { wide: true });
  sep();
  B('Link', 'Add or edit link', async () => { const prev = editor.getAttributes('link').href || 'https://'; const u = await askBox('Link', 'Link address (https://...). Leave empty to remove the link.', prev, 'Apply link'); if (u === null) return; if (u === '' ) return c().unsetLink().run(); if (!/^(https?:\/\/|mailto:|\/)/i.test(u)) return noteBox('Links must start with https://, http://, mailto: or /'); c().extendMarkRange('link').setLink({ href: u }).run(); }, () => editor.isActive('link'), { wide: true });
  B('Image', 'Insert image', () => { if (!uploadImage) return; const f = mk('input', { type: 'file', accept: 'image/png,image/jpeg,image/gif,image/webp' }); f.onchange = () => f.files[0] && insertImage(f.files[0]); f.click(); }, () => false, { wide: true });
  B('Video', 'Insert YouTube video', async () => { const u = await askBox('YouTube video', 'Paste a YouTube link', '', 'Insert video'); if (!u) return; const id = ytId(u); if (!id) return noteBox('That does not look like a YouTube link.'); c().insertContent({ type: 'youtube', attrs: { id } }).run(); }, () => editor.isActive('youtube'), { wide: true });
  B('Table', 'Insert table', () => c().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(), () => editor.isActive('table'), { wide: true });
  const tbl = mk('span', { class: 'mned-tbl', hidden: true });
  const T = (text, title, run) => tbl.append(mk('button', { type: 'button', class: 'mned-b wide', title, 'aria-label': nm(text, title), onclick: (e) => { e.preventDefault(); run(); } }, text));
  T('+Row', 'Add row below', () => c().addRowAfter().run()); T('-Row', 'Delete row', () => c().deleteRow().run());
  T('+Col', 'Add column right', () => c().addColumnAfter().run()); T('-Col', 'Delete column', () => c().deleteColumn().run()); T('-Table', 'Delete table', () => c().deleteTable().run());
  bar.append(tbl);
  const imgt = mk('span', { class: 'mned-tbl', hidden: true });
  const setImg = (patch) => { const a = editor.getAttributes('image'); const f = imgFrag(a.src || ''); const n = { ...f, ...patch }; const frag = (n.s !== 'f' ? 's=' + n.s : '') + (n.s !== 'f' && n.a !== 'c' ? '&' : '') + (n.a !== 'c' ? 'a=' + n.a : ''); editor.chain().focus().updateAttributes('image', { src: n.base + (frag ? '#' + frag : '') }).run(); };
  const I = (text, title, run) => imgt.append(mk('button', { type: 'button', class: 'mned-b wide', title, 'aria-label': nm(text, title), onclick: (e) => { e.preventDefault(); run(); } }, text));
  I('Small', 'Image size: small', () => setImg({ s: 's' })); I('Medium', 'Image size: medium', () => setImg({ s: 'm' })); I('Full', 'Image size: full width', () => setImg({ s: 'f' }));
  I('Left', 'Align image left (text wraps)', () => setImg({ a: 'l' })); I('Center', 'Center image', () => setImg({ a: 'c' })); I('Right', 'Align image right (text wraps)', () => setImg({ a: 'r' }));
  I('Caption', 'Image caption', async () => { const a = editor.getAttributes('image'); const c = await askBox('Image caption', 'Caption (leave empty to remove)', a.title || '', 'Save caption'); if (c !== null) editor.chain().focus().updateAttributes('image', { title: c.trim() || null }).run(); });
  I('Alt text', 'Image alt text', async () => { const a = editor.getAttributes('image'); const c = await askBox('Image description', 'Describe the image for screen readers', a.alt || '', 'Save description'); if (c !== null) editor.chain().focus().updateAttributes('image', { alt: c.trim() }).run(); });
  bar.append(imgt);
  sep();
  B(ICON.undo, 'Undo', () => c().undo().run(), () => false); B(ICON.redo, 'Redo', () => c().redo().run(), () => false);
  const srcBtn = mk('button', { type: 'button', class: 'mned-b wide mned-right', 'aria-pressed': 'false', title: 'Switch between formatted view and Markdown source', onclick: (e) => { e.preventDefault(); toggleSource(); } }, 'Markdown'); bar.append(srcBtn);
  function refresh() { for (const [b, a] of btns) b.dataset.active = a() ? '1' : ''; tbl.hidden = !editor.isActive('table'); imgt.hidden = !editor.isActive('image'); if (typeof tools === 'function' && !bar.querySelector('button[tabindex="0"]:not([hidden])') ) { const t = tools(); if (!t.some((b) => b.tabIndex === 0)) setTab(t[0]); } }
  function toggleSource() {
    sourceMode = !sourceMode; srcBtn.setAttribute('aria-pressed', String(sourceMode));
    if (sourceMode) { src.value = editor.getMarkdown(); src.hidden = false; area.hidden = true; bar.classList.add('src'); src.focus(); }
    else { editor.commands.setContent(src.value, { contentType: 'markdown' }); src.hidden = true; area.hidden = false; bar.classList.remove('src'); onChange(); }
  }
  src.addEventListener('input', () => onChange());
  const tools = () => [...bar.querySelectorAll('button')].filter((b) => !b.closest('[hidden]') && b.offsetParent !== null);
  const setTab = (cur) => { for (const b of bar.querySelectorAll('button')) b.tabIndex = b === cur ? 0 : -1; };
  bar.addEventListener('keydown', (e) => { const t = tools(), i = t.indexOf(document.activeElement); if (i < 0) return; let n = null; if (e.key === 'ArrowRight') n = t[(i + 1) % t.length]; else if (e.key === 'ArrowLeft') n = t[(i - 1 + t.length) % t.length]; else if (e.key === 'Home') n = t[0]; else if (e.key === 'End') n = t[t.length - 1]; if (n) { e.preventDefault(); setTab(n); n.focus(); } });
  bar.addEventListener('focusin', (e) => { if (e.target.tagName === 'BUTTON') setTab(e.target); });
  refresh(); setTab(tools()[0]);
  return {
    getMarkdown: () => (sourceMode ? src.value : editor.getMarkdown()),
    setMarkdown: (m) => { if (sourceMode) src.value = m; else editor.commands.setContent(m ?? '', { contentType: 'markdown' }); },
    destroy: () => { editor.destroy(); root.replaceChildren(); },
    focus: () => editor.commands.focus(),
  };
}
window.MNEditor = { create };
