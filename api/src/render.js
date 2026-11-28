import { Marked } from 'marked';
import { imageOrigin } from './config.js';
const IMG_PATH =
  '\\/api\\/images\\/[a-f0-9]{24}\\.(?:png|jpg|webp|gif)(?:#((?:s=[smf]|a=[lcr])(?:&(?:s=[smf]|a=[lcr]))?))?$';
const imgPattern = () => new RegExp('^' + imageOrigin().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + IMG_PATH);
export const isOwnImage = (u) => typeof u === 'string' && imgPattern().test(u) && !u.includes('#');
const esc = (x) =>
  String(x ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
export const marked = new Marked({ gfm: true });
marked.use({
  extensions: [
    {
      name: 'youtube',
      level: 'block',
      start: (src) => src.indexOf('{{youtube:'),
      tokenizer(src) {
        const m = /^\{\{youtube:([A-Za-z0-9_-]{11})\}\}[ \t]*(?:\n|$)/.exec(src);
        return m ? { type: 'youtube', raw: m[0], id: m[1] } : undefined;
      },
      renderer: (t) =>
        `<div class="video"><iframe src="https://www.youtube-nocookie.com/embed/${t.id}" title="YouTube video" loading="lazy" allowfullscreen referrerpolicy="strict-origin-when-cross-origin" allow="encrypted-media; picture-in-picture; fullscreen"></iframe></div>\n`,
    },
  ],
  renderer: {
    html: ({ text }) => esc(text),
    // Image size and alignment ride in the URL fragment (#s=m&a=l); the caption is the markdown title.
    image({ href, title, text }) {
      const m = imgPattern().exec(href ?? '');
      if (!m) return esc(text);
      const o = Object.fromEntries(
        (m[1] ?? '')
          .split('&')
          .filter(Boolean)
          .map((p) => p.split('=')),
      );
      const src = href.split('#')[0];
      const img = `<img src="${src}" alt="${esc(text)}" loading="lazy" decoding="async">`;
      const cls = `mnimg s-${o.s ?? 'f'} a-${o.a ?? 'c'}`;
      return `<span class="${cls}">${img}${title ? `<span class="cap">${esc(title)}</span>` : ''}</span>`;
    },
    link({ href, title, tokens }) {
      const inner = this.parser.parseInline(tokens);
      // Only web, mail and same-site links are kept.
      if (!/^(?:https?:\/\/|mailto:|\/(?!\/)|#)/i.test(String(href ?? '').trim())) return inner;
      return `<a href="${esc(href)}"${title ? ` title="${esc(title)}"` : ''}>${inner}</a>`;
    },
  },
});

// Fall back to escaped text rather than failing.
export const renderMd = (t) => {
  try {
    return marked.parse(String(t));
  } catch {
    return '<p>' + esc(String(t).slice(0, 5000)) + '</p>';
  }
};
