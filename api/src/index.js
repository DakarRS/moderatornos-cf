import { Hono } from 'hono';
import { renderMd } from './render.js';
import { configure, siteUrl } from './config.js';
import { syncDiscord } from './sync.js';
import { postReminders } from './reminders.js';
import { cacheMiddleware, bumpVersion } from './cache.js';
import { mountAdmin } from './admin.js';
import { countryName, countryNames } from './countries.js';

const app = new Hono();
app.use('/api/*', cacheMiddleware);
const tr = (t) =>
  t
    .replace(/=\s*any\((\$\d+)::\w+\[\]\)/g, 'in (select value from json_each($1))')
    .replace(/\$(\d+)/g, '?$1')
    .replace(/::\w+(\[\])?/g, '')
    .replace(/\bilike\b/g, 'like')
    .replace(/\bnow\(\)/g, "datetime('now')")
    .replace(/to_char\(updated_at, '[^']*'\)/g, "strftime('%Y-%m-%dT%H:%M:%S.000000Z', updated_at)");
const q = async (env, text, params = []) => {
  const p = params.map((x) => (Array.isArray(x) ? JSON.stringify(x) : typeof x === 'boolean' ? (x ? 1 : 0) : x));
  return (
    await env.DB.prepare(tr(text))
      .bind(...p)
      .all()
  ).results;
};

const BASE_HEADERS = {
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'access-control-allow-origin': '*',
  'cache-control': 'no-cache, private',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
};
const json = (body, status = 200, pretty = false) =>
  new Response(
    pretty
      ? JSON.stringify(body, null, 4)
      : JSON.stringify(body)
          .replace(/\//g, '\\/')
          .replace(/[\u0080-\uffff]/g, (ch) => '\\u' + ch.charCodeAt(0).toString(16).padStart(4, '0')),
    {
      status,
      headers: { ...BASE_HEADERS, 'content-type': 'application/json' },
    },
  );
const notFound = (message) => json({ message }, 404, true);

// validation
const label = (f) => f.replace(/_/g, ' ');
function validate(input, rules, extra = {}) {
  const errors = {};
  const add = (f, m) => (errors[f] ??= []).push(m);
  const out = {};
  for (const [f, r] of Object.entries(rules)) {
    const v = input.get(f);
    if (v === null || v === '') continue;
    if (r.int) {
      if (!/^[+-]?\d+$/.test(v)) {
        add(f, `The ${label(f)} field must be an integer.`);
        continue;
      }
      const n = parseInt(v, 10);
      if (r.min !== undefined && n < r.min) {
        add(f, `The ${label(f)} field must be at least ${r.min}.`);
        continue;
      }
      if (r.max !== undefined && n > r.max) {
        add(f, `The ${label(f)} field must not be greater than ${r.max}.`);
        continue;
      }
      out[f] = n;
    } else {
      if (r.max !== undefined && [...v].length > r.max) {
        add(f, `The ${label(f)} field must not be greater than ${r.max} characters.`);
        continue;
      }
      if (r.in && !r.in.includes(v)) {
        add(f, `The selected ${label(f)} is invalid.`);
        continue;
      }
      out[f] = v;
    }
  }
  return { out, errors };
}
const invalid = (errors) => {
  const first = Object.values(errors)[0][0];
  const n = Object.values(errors).reduce((a, e) => a + e.length, 0);
  return json({ message: n > 1 ? `${first} (and ${n - 1} more error${n - 1 > 1 ? 's' : ''})` : first, errors }, 422);
};

// pagination
function paginate(c, path, data, total, page, perPage) {
  const origin = new URL(c.req.url).origin;
  const params = new URLSearchParams(new URL(c.req.url).search);
  params.delete('page');
  const base = origin + path;
  const url = (p) => {
    const sp = new URLSearchParams(params);
    sp.set('page', String(p));
    return `${base}?${sp.toString().replace(/\+/g, '%20')}`;
  };
  const last = Math.max(1, Math.ceil(total / perPage));
  const links = [
    {
      url: page > 1 ? url(page - 1) : null,
      label: '&laquo; Previous',
      page: page > 1 ? page - 1 : null,
      active: false,
    },
  ];
  // Page links: all pages when few, else first two, last two and the current page with its neighbours.
  const pages = [];
  const onEachSide = 3;
  if (last <= onEachSide * 2 + 8) for (let i = 1; i <= last; i++) pages.push(i);
  else {
    const win = onEachSide * 2;
    const slider = page <= win ? [] : null;
    let start = Math.max(1, page - onEachSide),
      end = Math.min(last, page + onEachSide);
    if (page <= win) {
      for (let i = 1; i <= win + 2; i++) pages.push(i);
      pages.push('...', last - 1, last);
    } else if (page > last - win) {
      pages.push(1, 2, '...');
      for (let i = last - win - 1; i <= last; i++) pages.push(i);
    } else {
      pages.push(1, 2, '...');
      for (let i = start; i <= end; i++) pages.push(i);
      pages.push('...', last - 1, last);
    }
    void slider;
  }
  for (const p of pages)
    links.push(
      p === '...'
        ? { url: null, label: '...', page: null, active: false }
        : { url: url(p), label: String(p), page: p, active: p === page },
    );
  links.push({
    url: page < last ? url(page + 1) : null,
    label: 'Next &raquo;',
    page: page < last ? page + 1 : null,
    active: false,
  });
  return {
    data,
    links: {
      first: url(1),
      last: url(last),
      prev: page > 1 ? url(page - 1) : null,
      next: page < last ? url(page + 1) : null,
    },
    meta: {
      current_page: page,
      from: data.length ? (page - 1) * perPage + 1 : null,
      last_page: last,
      links,
      path: base,
      per_page: perPage,
      to: data.length ? (page - 1) * perPage + data.length : null,
      total,
    },
  };
}

// people
const isDeleted = (n) => typeof n === 'string' && /^deleted[ _]user/i.test(n);
const filled = (s) => typeof s === 'string' && s.trim() !== '';
const shownName = (p) => {
  const names = p.use_discord_name ? [p.discord_global_name, p.discord_username] : [];
  return names.find((n) => filled(n) && !isDeleted(n)) || p.display_name;
};
const DEL = (c) => `(${c} like 'deleted_user%')`;
const SHOWN_NAME_SQL = `lower(case when use_discord_name then coalesce(case when ${DEL('discord_global_name')} then null else nullif(discord_global_name, '') end, case when ${DEL('discord_username')} then null else nullif(discord_username, '') end, display_name) else display_name end)`;
const PERSON_COLS = `id, display_name, country_code, website, bio, avatar_path, joined_on::text as joined_on, left_on::text as left_on, joined_precision, left_precision, discord_username, discord_global_name, discord_avatar_path, hide_discord_avatar, use_discord_name, to_char(updated_at, 'YYYY-MM-DD"T"HH24:MI:SS".000000Z"') as updated_at`;

function personJson(p, cats, origin) {
  let avatar = null;
  if (p.avatar_path) avatar = `${origin}/storage/${p.avatar_path}`;
  else if (!p.hide_discord_avatar && p.discord_avatar_path) avatar = `${origin}/api/avatars/${p.discord_avatar_path}`;
  return {
    id: Number(p.id),
    display_name: shownName(p),
    categories: cats.map((c) => ({ name: c.name, slug: c.slug })),
    country: p.country_code ? { code: p.country_code, name: countryName(p.country_code) } : null,
    website: p.website,
    bio: p.bio,
    avatar_url: avatar,
    joined_on: p.joined_on,
    left_on: p.left_on,
    joined_precision: p.joined_precision,
    left_precision: p.left_precision,
    updated_at: p.updated_at,
  };
}
async function categoriesFor(env, ids) {
  if (!ids.length) return {};
  const rows = await q(
    env,
    'select cp.person_id, c.name, c.slug from category_person cp join categories c on c.id = cp.category_id where cp.person_id = any($1::bigint[]) order by c.sort_order',
    [ids],
  );
  const m = {};
  for (const r of rows) (m[r.person_id] ??= []).push(r);
  return m;
}
// Each word must match the name or a country.
function searchSql(search, params, startAt = 1) {
  const parts = [];
  for (const term of (search ?? '').trim().split(/\s+/).filter(Boolean)) {
    const codes = Object.entries(countryNames())
      .filter(([, n]) => n.toLowerCase().includes(term.toLowerCase()))
      .map(([c]) => c);
    params.push(`%${term}%`);
    const like = `$${startAt + params.length - 1}`;
    params.push(codes);
    parts.push(
      `(display_name ilike ${like} or discord_username ilike ${like} or discord_global_name ilike ${like} or country_code = any($${startAt + params.length - 1}::text[]))`,
    );
  }
  return parts.length ? parts.join(' and ') : 'true';
}

const DELETED = /^deleted[ _]user/i;
const nameOf = (p) => shownName(p).toLowerCase();
async function allPeople(env) {
  return q(
    env,
    `select ${PERSON_COLS}, (select group_concat(c.slug) from category_person cp join categories c on c.id = cp.category_id where cp.person_id = people.id) as cat_slugs from people where hidden = 0`,
  );
}
function matchPeople(rows, search) {
  const terms = (search ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((t) => t.toLowerCase());
  return rows.filter((p) =>
    terms.every(
      (t) =>
        [p.display_name, p.discord_username, p.discord_global_name].some((n) => n && n.toLowerCase().includes(t)) ||
        (p.country_code && (countryName(p.country_code) ?? '').toLowerCase().includes(t)),
    ),
  );
}
app.get('/api/people', async (c) => {
  const input = new URL(c.req.url).searchParams;
  const { out, errors } = validate(input, {
    search: { max: 100 },
    category: {},
    sort: { in: ['joined', 'joined_desc', 'name'] },
    page: { int: true, min: 1, max: 1000000 },
    per_page: { int: true, min: 1, max: 100 },
  });
  if (out.category !== undefined) {
    const ex = await q(c.env, 'select 1 from categories where slug = $1', [out.category]);
    if (!ex.length) (errors.category ??= []).push('The selected category is invalid.');
  }
  if (Object.keys(errors).length) return invalid(errors);
  const page = out.page ?? 1,
    perPage = out.per_page ?? 12,
    sort = out.sort ?? 'joined';
  let rows = matchPeople(await allPeople(c.env), out.search);
  if (out.category !== undefined) rows = rows.filter((p) => (p.cat_slugs ?? '').split(',').includes(out.category));
  const byName = (a, b) => (nameOf(a) < nameOf(b) ? -1 : nameOf(a) > nameOf(b) ? 1 : 0) || a.id - b.id;
  const byJoined = (dir) => (a, b) => {
    if ((a.joined_on == null) !== (b.joined_on == null)) return a.joined_on == null ? 1 : -1;
    return (a.joined_on === b.joined_on ? 0 : (a.joined_on < b.joined_on ? -1 : 1) * dir) || byName(a, b);
  };
  rows.sort(sort === 'name' ? byName : byJoined(sort === 'joined_desc' ? -1 : 1));
  const total = rows.length;
  const slice = rows.slice((page - 1) * perPage, page * perPage);
  const cats = await categoriesFor(
    c.env,
    slice.map((r) => r.id),
  );
  const origin = new URL(c.req.url).origin;
  return json(
    paginate(
      c,
      '/api/people',
      slice.map((r) => personJson(r, cats[r.id] ?? [], origin)),
      total,
      page,
      perPage,
    ),
  );
});

app.get('/api/people/:id{[0-9]{1,18}}', async (c) => {
  const rows = await q(c.env, `select ${PERSON_COLS} from people where id = $1 and hidden = 0`, [c.req.param('id')]);
  if (!rows.length) return notFound(`No query results for model [App\\Models\\Person] ${c.req.param('id')}`);
  const cats = await categoriesFor(c.env, [rows[0].id]);
  return json({ data: personJson(rows[0], cats[rows[0].id] ?? [], new URL(c.req.url).origin) });
});

app.get('/api/categories', async (c) => {
  const input = new URL(c.req.url).searchParams;
  const { out, errors } = validate(input, { search: { max: 100 } });
  if (Object.keys(errors).length) return invalid(errors);
  const rows = matchPeople(await allPeople(c.env), out.search);
  const cats = await q(c.env, 'select name, slug from categories order by sort_order, name');
  return json({
    data: cats.map((k) => ({
      name: k.name,
      slug: k.slug,
      people_count: rows.filter((p) => (p.cat_slugs ?? '').split(',').includes(k.slug)).length,
    })),
    meta: { total_people: rows.length },
  });
});

app.get('/api/avatars/:key{[a-f0-9]{24}-[a-z0-9_]{1,40}}', async (c) => {
  const rows = await q(c.env, 'select mime, image, still from person_avatars where key = $1', [c.req.param('key')]);
  if (!rows.length) return notFound('No query results for model [App\\Models\\PersonAvatar]');
  const still = c.req.query('still') === '1' && rows[0].still;
  if (still) rows[0] = { mime: 'image/png', image: rows[0].still };
  const bin = Uint8Array.from(atob(rows[0].image), (ch) => ch.charCodeAt(0));
  return new Response(bin, {
    headers: { ...BASE_HEADERS, 'content-type': rows[0].mime, 'cache-control': 'public, max-age=31536000, immutable' },
  });
});

app.get('/api/images/:key{[a-f0-9]{24}\\.(?:png|jpg|webp|gif)}', async (c) => {
  const rows = await q(c.env, 'select mime, image from solution_images where key = $1', [c.req.param('key')]);
  if (!rows.length) return notFound('Not found.');
  const bin = Uint8Array.from(atob(rows[0].image), (ch) => ch.charCodeAt(0));
  return new Response(bin, {
    headers: {
      ...BASE_HEADERS,
      'content-type': rows[0].mime,
      'cache-control': 'public, max-age=31536000, immutable',
      'cross-origin-resource-policy': 'cross-origin',
    },
  });
});

// solutions
const md = (t) => (filled(t) ? renderMd(t) : null);
const SOL_COLS =
  'id, slug, title, symptoms, cause, fix, article, meta_description, social_image, edition, versions, last_verified_on::text as last_verified_on, to_char(updated_at, \'YYYY-MM-DD"T"HH24:MI:SS".000000Z"\') as updated_at';
async function solutionsJson(env, rows) {
  const tags = {};
  if (rows.length) {
    const t = await q(
      env,
      'select st.solution_id, t.name, t.slug from solution_tag st join tags t on t.id = st.tag_id where st.solution_id = any($1::bigint[]) order by t.name',
      [rows.map((r) => r.id)],
    );
    for (const r of t) (tags[r.solution_id] ??= []).push({ name: r.name, slug: r.slug });
  }
  return rows.map((r) => ({
    slug: r.slug,
    title: r.title,
    symptoms: r.symptoms,
    cause: r.cause,
    fix: r.fix,
    html: { symptoms: md(r.symptoms), cause: md(r.cause), fix: md(r.fix), article: md(r.article) },
    article: r.article ?? null,
    meta_description: r.meta_description ?? null,
    social_image: r.social_image ?? null,
    edition: r.edition,
    versions: r.versions,
    tags: tags[r.id] ?? [],
    last_verified_on: r.last_verified_on,
    updated_at: r.updated_at,
  }));
}
const tri = (w) => {
  const t = new Set();
  const x = `  ${w.toLowerCase()} `;
  for (let i = 0; i < x.length - 2; i++) t.add(x.slice(i, i + 3));
  return t;
};
const sim = (a, b) => {
  const A = tri(a),
    B = tri(b);
  let n = 0;
  for (const t of A) if (B.has(t)) n++;
  return n / (A.size + B.size - n || 1);
};
// Typo-tolerant title match: best score of the search against any run of words in the title.
const wordSim = (search, title) => {
  const ws = title.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const k = search.trim().split(/\s+/).length;
  let best = 0;
  for (let i = 0; i < ws.length; i++) best = Math.max(best, sim(search, ws.slice(i, i + k).join(' ')));
  return best;
};
const ftsQuery = (s) =>
  s
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((w) => `"${w}"`)
    .join(' ');
app.get('/api/solutions', async (c) => {
  const input = new URL(c.req.url).searchParams;
  const { out, errors } = validate(input, {
    search: { max: 200 },
    tag: {},
    edition: { in: ['java', 'bedrock'] },
    page: { int: true, min: 1, max: 1000000 },
    per_page: { int: true, min: 1, max: 100 },
  });
  if (out.tag !== undefined) {
    const ex = await q(c.env, 'select 1 from tags where slug = $1', [out.tag]);
    if (!ex.length) (errors.tag ??= []).push('The selected tag is invalid.');
  }
  if (Object.keys(errors).length) return invalid(errors);
  const page = out.page ?? 1,
    perPage = out.per_page ?? 20;
  const params = [];
  let where = 'is_published = 1';
  if (out.edition) {
    params.push(out.edition);
    where += ` and edition in ($${params.length}, 'both')`;
  }
  if (out.tag !== undefined) {
    params.push(out.tag);
    where += ` and exists (select 1 from solution_tag st join tags t on t.id = st.tag_id where st.solution_id = solutions.id and t.slug = $${params.length})`;
  }
  let rows = await q(c.env, `select ${SOL_COLS} from solutions where ${where}`, params);
  const search = (out.search ?? '').trim();
  if (search) {
    const fq = ftsQuery(search);
    const rank = new Map();
    if (fq)
      for (const r of await q(
        c.env,
        'select rowid, bm25(solutions_fts, 10, 3, 2, 1) as r from solutions_fts where solutions_fts match $1',
        [fq],
      ))
        rank.set(Number(r.rowid), r.r);
    const sims = new Map(rows.map((r) => [Number(r.id), wordSim(search, r.title)]));
    rows = rows.filter((r) => rank.has(Number(r.id)) || sims.get(Number(r.id)) >= 0.4);
    rows.sort(
      (a, b) =>
        (rank.get(Number(a.id)) ?? 1e9) - (rank.get(Number(b.id)) ?? 1e9) ||
        sims.get(Number(b.id)) - sims.get(Number(a.id)) ||
        a.title.toLowerCase().localeCompare(b.title.toLowerCase()) ||
        a.id - b.id,
    );
  } else
    rows.sort(
      (a, b) =>
        (a.title.toLowerCase() < b.title.toLowerCase() ? -1 : a.title.toLowerCase() > b.title.toLowerCase() ? 1 : 0) ||
        a.id - b.id,
    );
  const total = rows.length;
  return json(
    paginate(
      c,
      '/api/solutions',
      await solutionsJson(c.env, rows.slice((page - 1) * perPage, page * perPage)),
      total,
      page,
      perPage,
    ),
  );
});
app.get('/api/solutions/:slug{[a-z0-9-]{1,255}}', async (c) => {
  const rows = await q(c.env, `select ${SOL_COLS} from solutions where is_published = true and slug = $1`, [
    c.req.param('slug'),
  ]);
  if (!rows.length) return notFound('No query results for model [App\\Models\\Solution]');
  return json({ data: (await solutionsJson(c.env, rows))[0] });
});
const MCLOGS = /^(?:https?:\/\/)?(?:www\.)?mclo\.gs\/([A-Za-z0-9]{1,32})\/?$/;
app.post('/api/solutions/match', async (c) => {
  let body = {};
  try {
    body = await c.req.json();
  } catch {
    /* form or empty */
  }
  const url = typeof body.url === 'string' ? body.url : '';
  const msg = 'Paste a link to a log on mclo.gs, like https://mclo.gs/abc123.';
  if (!url)
    return json({ message: 'The url field is required.', errors: { url: ['The url field is required.'] } }, 422);
  if ([...url].length > 200)
    return json(
      {
        message: 'The url field must not be greater than 200 characters.',
        errors: { url: ['The url field must not be greater than 200 characters.'] },
      },
      422,
    );
  const m = MCLOGS.exec(url.trim());
  if (!m) return json({ message: msg, errors: { url: [msg] } }, 422);
  let res;
  try {
    res = await fetch(`https://api.mclo.gs/1/raw/${m[1]}`, { headers: { accept: 'text/plain' } });
  } catch {
    return json({ message: 'mclo.gs isn’t responding right now. Try again in a moment.' }, 502);
  }
  if (res.status === 404) {
    const nf = 'We couldn’t find that log on mclo.gs.';
    return json({ message: nf, errors: { url: [nf] } }, 422);
  }
  if (!res.ok) return json({ message: 'mclo.gs isn’t responding right now. Try again in a moment.' }, 502);
  const log = (await res.text()).slice(0, 10 * 1024 * 1024).toLowerCase();
  const sigs = await q(
    c.env,
    'select s.solution_id, s.pattern from solution_signatures s join solutions so on so.id = s.solution_id where so.is_published = true',
  );
  const hits = {};
  for (const s of sigs) if (log.includes(s.pattern.toLowerCase())) hits[s.solution_id] = (hits[s.solution_id] ?? 0) + 1;
  const ids = Object.keys(hits);
  if (!ids.length) return json({ data: [] });
  const rows = await q(c.env, `select ${SOL_COLS} from solutions where id = any($1::bigint[])`, [ids]);
  rows.sort((a, b) => hits[b.id] - hits[a.id] || a.title.toLowerCase().localeCompare(b.title.toLowerCase()));
  return json({ data: await solutionsJson(c.env, rows.slice(0, 10)) });
});

app.post('/api/discord-sync', async (c) => {
  const secret = c.env.DISCORD_SYNC_TOKEN ?? '';
  const given = c.req.header('X-Sync-Token') ?? '';
  const eq = secret.length >= 24 && secret.length === given.length && [...secret].every((ch, i) => ch === given[i]);
  if (!eq) return notFound('');
  const result = await syncDiscord(c.env);
  await bumpVersion(c.env);
  return json({ ok: !/ 0 synced, 0 not found, [1-9]/.test(result), result });
});

mountAdmin(app, q);
app.notFound((c) =>
  /text\/html/.test(c.req.header('accept') ?? '') && !/^\/(api|admin-api|storage)\//.test(new URL(c.req.url).pathname)
    ? new Response(null, {
        status: 302,
        headers: { location: siteUrl() + new URL(c.req.url).pathname, 'cache-control': 'no-store' },
      })
    : notFound(`The route ${new URL(c.req.url).pathname.replace(/^\//, '')} could not be found.`),
);
app.onError((e, c) => {
  console.error(e.message);
  return json({ message: 'Server Error' }, 500);
});

export default {
  fetch(request, env, ctx) {
    configure(env, request.url);
    return app.fetch(request, env, ctx);
  },
  scheduled: (event, env, ctx) =>
    ctx.waitUntil(
      (async () => {
        configure(env, 'https://localhost');
        // Each job is wrapped separately so one failing does not stop the other.
        try {
          const r = await syncDiscord(env);
          await bumpVersion(env);
          console.log(r);
        } catch (e) {
          console.log('discord sync failed', e.message);
        }
        try {
          const r = await postReminders(env, { now: env.BIRTHDAY_NOW ? new Date(env.BIRTHDAY_NOW) : new Date() });
          console.log(
            'birthday reminders',
            JSON.stringify({
              date: r.date,
              posted: r.posted,
              skipped: r.skipped,
              today: r.today.length,
              tomorrow: r.tomorrow.length,
            }),
          );
        } catch (e) {
          console.log('birthday reminders failed', e.message);
        }
      })(),
    ),
};
