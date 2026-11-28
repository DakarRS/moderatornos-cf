import bcrypt from 'bcryptjs';
import QRCode from './qr/index.js';
import { PAGE, APP_JS } from './adminui.js';
import THEME_JS from './ui_theme.js';
import { BIRTHDAYS_JS } from './birthdaysui.js';
import { mountBirthdays } from './birthdays.js';
import { pwProblem } from './policy.js';
import { renderMd, isOwnImage } from './render.js';
import { imageOrigin, siteUrl } from './config.js';
import { syncDiscord } from './sync.js';
import EDITOR_JS from './editorjs.js';
import { bumpVersion } from './cache.js';
import { hmac, same, sha256, randHex, encrypt, decrypt, newSecret, checkTotp, otpauth, recoveryCode } from './auth.js';

const uiCsp = () =>
  "default-src 'none'; script-src 'self' https://challenges.cloudflare.com; worker-src 'none'; frame-src https://challenges.cloudflare.com https://www.youtube-nocookie.com; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' blob: " +
  imageOrigin() +
  "; font-src 'self' " +
  siteUrl() +
  "; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const SEC = {
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'cache-control': 'no-store',
  'x-frame-options': 'DENY',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
};
// The sign-in page, with the Turnstile site key and the absolute share-image address filled in.
const page = (siteKey, secret) => {
  const html = PAGE.replaceAll('{{SITE_URL}}', siteUrl());
  return secret && siteKey
    ? html.replace('name="ts-sitekey" content=""', `name="ts-sitekey" content="${siteKey}"`)
    : html;
};
const siteHost = () => new URL(siteUrl()).hostname;
const onSite = (c) => {
  const h = new URL(c.req.url).hostname;
  return h === siteHost() || h.endsWith('.' + siteHost());
};
const UI = (body, type) =>
  new Response(body, { headers: { 'content-type': type, 'content-security-policy': uiCsp(), ...SEC } });
const J = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...SEC, ...headers } });
const now = () => Math.floor(Date.now() / 1000);
const USERNAME = /^[A-Za-z0-9][A-Za-z0-9._-]{2,49}$/;
const USERNAME_MSG = 'Use 3 to 50 letters, numbers, dots, dashes or underscores, starting with a letter or number.';
const PW_MIN = 12;
// bcrypt reads only 72 bytes, so long passwords are hashed with SHA-256 first (marked p1$). Plain bcrypt hashes still verify.
const pre = async (pw) => {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pw)));
  let s = '';
  for (const x of d) s += String.fromCharCode(x);
  return btoa(s);
};
const sha1hex = async (t) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(t)))]
    .map((x) => x.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
// Have I Been Pwned range lookup. Only the first 5 characters of the SHA-1 are sent.
const hibpRange = async (prefix) => {
  try {
    const r = await fetch('https://api.pwnedpasswords.com/range/' + prefix, {
      headers: { 'add-padding': 'true', 'user-agent': 'moderatornos-admin' },
      signal: AbortSignal.timeout(3000),
    });
    return r.ok ? await r.text() : null;
  } catch {
    return null;
  }
};
const pwnedCount = async (pw) => {
  const h = await sha1hex(pw);
  const t = await hibpRange(h.slice(0, 5));
  if (t === null) return null;
  for (const line of t.split('\n')) {
    const [suf, n] = line.trim().split(':');
    if (suf === h.slice(5)) return Number(n) || 0;
  }
  return 0;
};
// If the service is down the local rules still apply.
const pwFull = async (pw, user) => {
  const pe = pwProblem(pw, user);
  if (pe) return pe;
  const n = await pwnedCount(pw);
  return n > 0 ? 'That password appears in known data breaches. Choose a different one.' : null;
};
const pwHash = async (pw) => 'p1$' + (await bcrypt.hash(await pre(pw), 10));
const pwCheck = async (pw, h) =>
  h.startsWith('p1$') ? bcrypt.compare(await pre(pw), h.slice(3)) : bcrypt.compare(pw, h);
const DUMMY = '$2a$10$7EqJtq98hPqEX7fNZaFWoOhi5BeR4lGwxZ5Bq2yVYk8xV6y9Zf1uK';
const ISSUER = 'Moderatornos';
const cookie = (v, age) => `mn_admin=${v}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${age}`;
const ipFails = new Map(); // extra best-effort throttle; the real lockout lives in the database

export function mountAdmin(app) {
  const all = async (env, sql, ...p) =>
    (
      await env.DB.prepare(sql)
        .bind(...p)
        .all()
    ).results;
  const first = (env, sql, ...p) =>
    env.DB.prepare(sql)
      .bind(...p)
      .first();
  const run = (env, sql, ...p) =>
    env.DB.prepare(sql)
      .bind(...p)
      .run();

  app.get(
    '/up',
    () => new Response('OK', { headers: { 'cache-control': 'no-store', 'content-type': 'text/plain; charset=UTF-8' } }),
  );
  app.get('/admin/login', () => new Response(null, { status: 302, headers: { location: '/admin' } }));
  app.get(
    '/favicon.ico',
    () => new Response(null, { status: 204, headers: { 'cache-control': 'public, max-age=86400' } }),
  );
  app.get('/admin', (c) =>
    onSite(c) || c.env.NO_REDIRECT
      ? UI(page(c.env.TURNSTILE_SITEKEY, c.env.TURNSTILE_SECRET), 'text/html; charset=utf-8')
      : new Response(null, { status: 302, headers: { location: `${siteUrl()}/admin`, 'cache-control': 'no-store' } }),
  );
  app.get('/admin-api/pw-range/:p{[0-9A-Fa-f]{5}}', async (c) => {
    if (!(await rateOk(c.env, 'pwr:' + (c.req.header('cf-connecting-ip') ?? 'x'), 60, 60)))
      return J({ message: 'Too many checks. Wait a minute.' }, 429);
    const t = await hibpRange(c.req.param('p').toUpperCase());
    return t === null
      ? J({ unavailable: true })
      : J({
          lines: t
            .split('\n')
            .map((l) => l.trim())
            .filter((l) => l && !/:0$/.test(l)),
        });
  });
  app.get('/admin/editor.js', () => UI(EDITOR_JS, 'text/javascript; charset=utf-8'));
  app.get('/admin/theme.js', () => UI(THEME_JS, 'text/javascript; charset=utf-8'));
  app.get('/admin/app.js', () => UI(APP_JS + BIRTHDAYS_JS, 'text/javascript; charset=utf-8'));

  // sessions
  const session = async (env, u) => {
    const exp = now() + 7200;
    const body = `${u.id}.${u.token_epoch}.${exp}`;
    return cookie(`${body}.${await hmac(env, 'session', body)}`, 7200);
  };
  // Cookie for known devices, so guesses from elsewhere cannot lock out someone signed in here.
  const devCookie = async (env, u) =>
    `mn_dev=${u.id}.${await hmac(env, 'device', String(u.id))}; Path=/admin-api; HttpOnly; Secure; SameSite=Strict; Max-Age=7776000`;
  const knownDevice = async (c, u) => {
    if (!u) return false;
    const m = /(?:^|; )mn_dev=(\d+)\.([a-f0-9]+)/.exec(c.req.header('cookie') ?? '');
    return !!m && Number(m[1]) === u.id && same(m[2], await hmac(c.env, 'device', String(u.id)));
  };
  const withDev = async (c, u, res) => {
    res.headers.append('set-cookie', await devCookie(c.env, u));
    return res;
  };
  const pendingToken = async (env, id) => {
    const body = `p.${id}.${now() + 300}`;
    return `${body}.${await hmac(env, 'pending', body)}`;
  };
  const readPending = async (env, t) => {
    const [p, id, exp, sig] = String(t).split('.');
    return p === 'p' && sig && Number(exp) > now() && same(sig, await hmac(env, 'pending', `${p}.${id}.${exp}`))
      ? id
      : null;
  };

  // Origin check on writes, on top of SameSite=Strict.
  app.use('/admin-api/*', async (c, next) => {
    if (c.req.method !== 'GET') {
      const o = c.req.header('origin');
      if (o && o !== new URL(c.req.url).origin) return J({ message: 'Bad origin.' }, 403);
      const ct = c.req.header('content-type') ?? '';
      if (ct.includes('json')) {
        let ok = false;
        try {
          const tx = await c.req.raw.clone().text();
          if (!tx.trim()) ok = true;
          else {
            const v = JSON.parse(tx);
            ok = v !== null && typeof v === 'object' && !Array.isArray(v);
          }
        } catch {}
        if (!ok) return J({ message: 'The request was not a valid JSON object.' }, 400);
      }
      if (
        Number(c.req.header('content-length') ?? 0) > 1_000_000 &&
        !/\/admin-api\/images$/.test(c.req.path) &&
        !/\/photo$/.test(c.req.path)
      )
        return J({ message: 'Request too large.' }, 413);
      const isPhoto =
        (c.req.method === 'PUT' && /\/photo$/.test(c.req.path)) ||
        (c.req.method === 'POST' && c.req.path === '/admin-api/images');
      if (!isPhoto && !ct.includes('application/json')) return J({ message: 'JSON required.' }, 415);
    }
    await next();
    if (c.req.method !== 'GET' && c.res.status < 300) {
      if (/^\/admin-api\/(people|solutions|categories)/.test(c.req.path)) await bumpVersion(c.env);
      const u = c.get('user');
      if (u && !/^\/admin-api\/(logout|invite-info|reset-info)/.test(c.req.path)) {
        let keys = '';
        try {
          if ((c.req.header('content-type') ?? '').includes('json')) {
            const b = await c.req.json();
            if (b && typeof b === 'object' && !/password|2fa|invitations|reset|recover/.test(c.req.path))
              keys = Object.keys(b).join(',');
          }
        } catch {}
        await run(
          c.env,
          'insert into audit_log (ts, user_id, username, method, path, status, fields) values (?1, ?2, ?3, ?4, ?5, ?6, ?7)',
          now(),
          u.id,
          u.username,
          c.req.method,
          c.req.path.slice(0, 120),
          c.res.status,
          keys.slice(0, 200),
        );
      }
    }
  });

  const PUBLIC = new Set([
    '/admin-api/login',
    '/admin-api/login/2fa',
    '/admin-api/logout',
    '/admin-api/accept',
    '/admin-api/invite-info',
    '/admin-api/config',
    '/admin-api/reset-info',
    '/admin-api/reset',
    '/admin-api/recover',
  ]);
  const PUBLIC_RANGE = /^\/admin-api\/pw-range\/[0-9A-Fa-f]{5}$/;
  app.use('/admin-api/*', async (c, next) => {
    if (PUBLIC.has(c.req.path) || PUBLIC_RANGE.test(c.req.path)) return next();
    const m = /(?:^|; )mn_admin=([^;]+)/.exec(c.req.header('cookie') ?? '');
    if (m) {
      const [id, epoch, exp, sig] = m[1].split('.');
      if (sig && Number(exp) > now() && same(sig, await hmac(c.env, 'session', `${id}.${epoch}.${exp}`))) {
        const u = await first(
          c.env,
          'select id, username, role, token_epoch, totp_enabled from users where id = ?1',
          id,
        );
        if (u && String(u.token_epoch) === epoch) {
          c.set('user', u);
          return next();
        }
      }
    }
    if (c.req.path === '/admin-api/me') return J({ anonymous: true });
    return J({ message: 'Unauthenticated.' }, 401);
  });
  const adminOnly = async (c, next) => (c.get('user').role === 'admin' ? next() : J({ message: 'Admins only.' }, 403));
  mountBirthdays(app, { J, all, first, run, adminOnly });

  // Fixed-window rate limit kept in D1 so every isolate shares it.
  const rateOk = async (env, key, limit, secs) => {
    const w = Math.floor(Date.now() / 1000 / secs);
    const r = await first(
      env,
      'insert into rate_limits (k, w, n) values (?1, ?2, 1) on conflict (k, w) do update set n = n + 1 returning n',
      key,
      w,
    );
    if (Math.random() < 0.02)
      await run(env, 'delete from rate_limits where k like ?2 and w < ?1', w - 5, key.split(':')[0] + ':%');
    return r.n <= limit;
  };
  const turnstileOk = async (env, token, ip) => {
    if (typeof token !== 'string' || !token || token.length > 2048) return false;
    try {
      const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method: 'POST',
        body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token, remoteip: ip }),
      });
      const j = await r.json();
      return j.success === true;
    } catch {
      return false;
    }
  };
  app.get('/admin-api/config', (c) =>
    J({ turnstile_sitekey: c.env.TURNSTILE_SECRET ? (c.env.TURNSTILE_SITEKEY ?? null) : null }),
  );

  // login (password, then optional authenticator code)
  const failure = async (env, u) => {
    if (!u) return;
    const n = u.failed_attempts + 1;
    await run(
      env,
      'update users set failed_attempts = ?2, locked_until = ?3 where id = ?1',
      u.id,
      n >= 5 ? 0 : n,
      n >= 5 ? now() + 900 : 0,
    );
  };
  app.post('/admin-api/login', async (c) => {
    const ip = c.req.header('cf-connecting-ip') ?? 'x';
    const f = ipFails.get(ip) ?? { n: 0, t: Date.now() };
    if (f.n >= 20 && Date.now() - f.t < 60000) return J({ message: 'Too many attempts. Try again in a minute.' }, 429);
    if (!(await rateOk(c.env, 'login:' + ip, 10, 60)))
      return J({ message: 'Too many attempts. Try again in a minute.' }, 429);
    const b = await c.req.json().catch(() => ({}));
    if (c.env.TURNSTILE_SECRET && !(await turnstileOk(c.env, b.turnstile, ip)))
      return J({ message: 'Please complete the human check and try again.' }, 422);
    const u = await first(c.env, 'select * from users where lower(username) = lower(?1)', String(b.username ?? ''));
    // Lockout is per username and IP. Every failure gets the same answer.
    const lockKey =
        'lock:' +
        String(b.username ?? '')
          .toLowerCase()
          .slice(0, 60) +
        '|' +
        ip,
      lockWin = Math.floor(Date.now() / 1000 / 900);
    const lk = await first(c.env, 'select n from rate_limits where k = ?1 and w = ?2', lockKey, lockWin);
    const FAIL = {
      message:
        'Sign-in failed. Check your username and password and try again. After several failed tries, wait 15 minutes.',
    };
    const known = await knownDevice(c, u);
    // Known devices skip the per-IP lock but are capped at 15 wrong tries per 15 minutes.
    const devKey = 'devlock:' + (u ? u.id : 0),
      dk = known ? await first(c.env, 'select n from rate_limits where k = ?1 and w = ?2', devKey, lockWin) : null;
    if (known ? (dk?.n ?? 0) >= 15 : (lk?.n ?? 0) >= 5 || (u && u.locked_until > now())) {
      await bcrypt.compare('x', DUMMY);
      return J(FAIL, 422);
    }
    const ok = await pwCheck(String(b.password ?? ''), u ? u.password : DUMMY);
    if (!u || !ok) {
      ipFails.set(ip, { n: f.n + 1, t: f.n ? f.t : Date.now() });
      await rateOk(c.env, lockKey, 1000, 900);
      if (known) await rateOk(c.env, devKey, 1000, 900);
      return J(FAIL, 422);
    }
    await run(c.env, 'delete from rate_limits where k in (?1, ?2)', lockKey, devKey);
    if (u.totp_enabled) return J({ needs_2fa: true, pending: await pendingToken(c.env, u.id) });
    await run(c.env, 'update users set failed_attempts = 0 where id = ?1', u.id);
    return withDev(c, u, J({ ok: true }, 200, { 'set-cookie': await session(c.env, u) }));
  });
  app.post('/admin-api/login/2fa', async (c) => {
    const b = await c.req.json().catch(() => ({}));
    if (!(await rateOk(c.env, 'twofa:' + (c.req.header('cf-connecting-ip') ?? 'x'), 15, 60)))
      return J({ message: 'Too many attempts. Try again in a minute.' }, 429);
    const id = await readPending(c.env, b.pending);
    if (!id) return J({ message: 'That sign-in expired. Start again.' }, 422);
    const u = await first(c.env, 'select * from users where id = ?1', id);
    if (!u || !u.totp_enabled) return J({ message: 'That sign-in expired. Start again.' }, 422);
    if (u.locked_until > now()) return J({ message: 'Too many failed attempts. Try again in 15 minutes.' }, 429);
    const code = String(b.code ?? '').trim();
    let good = false;
    const step = await checkTotp(await decrypt(c.env, u.totp_secret), code, u.totp_last_step);
    if (step) {
      await run(c.env, 'update users set totp_last_step = ?2, failed_attempts = 0 where id = ?1', u.id, step);
      good = true;
    } else if (/^[0-9a-f]{6}-[0-9a-f]{6}$/i.test(code)) {
      const hashes = JSON.parse(u.recovery_hashes ?? '[]');
      const h = await sha256(code.toLowerCase());
      if (hashes.includes(h)) {
        await run(
          c.env,
          'update users set recovery_hashes = ?2, failed_attempts = 0 where id = ?1',
          u.id,
          JSON.stringify(hashes.filter((x) => x !== h)),
        );
        good = true;
      }
    }
    if (!good) {
      await failure(c.env, u);
      return J({ message: 'That code is not right.' }, 422);
    }
    return withDev(c, u, J({ ok: true }, 200, { 'set-cookie': await session(c.env, u) }));
  });
  app.post('/admin-api/logout', async (c) => {
    // Logging out bumps the account's epoch so old session cookies stop working.
    const m = /(?:^|; )mn_admin=([^;]+)/.exec(c.req.header('cookie') ?? '');
    if (m) {
      const [id, epoch, exp, sig] = m[1].split('.');
      if (sig && Number(exp) > now() && same(sig, await hmac(c.env, 'session', `${id}.${epoch}.${exp}`)))
        await run(
          c.env,
          'update users set token_epoch = token_epoch + 1 where id = ?1 and token_epoch = ?2',
          id,
          Number(epoch),
        );
    }
    return J({ ok: true }, 200, { 'set-cookie': cookie('', 0) });
  });

  const bumpEpoch = (env, id) => run(env, 'update users set token_epoch = token_epoch + 1 where id = ?1', id);
  const reauth = async (c, b) => {
    if (!(await rateOk(c.env, 'reauth:' + c.get('user').id, 8, 600))) return null;
    const u = await first(c.env, 'select * from users where id = ?1', c.get('user').id);
    return (await pwCheck(String(b.password ?? ''), u.password)) ? u : null;
  };

  app.get('/admin-api/me', (c) => {
    const u = c.get('user');
    return J({ username: u.username, role: u.role, totp_enabled: !!u.totp_enabled });
  });
  app.post('/admin-api/me/password', async (c) => {
    const b = await c.req.json().catch(() => ({}));
    const u = await reauth(c, b);
    if (!u) return J({ message: 'Current password is wrong.' }, 422);
    if (typeof b.new_password === 'string' && (await pwCheck(b.new_password, u.password)))
      return J({ message: 'Choose a password that is different from the current one.' }, 422);
    {
      const pe = await pwFull(b.new_password, u.username);
      if (pe) return J({ message: pe }, 422);
    }
    await run(
      c.env,
      'update users set password = ?2, token_epoch = token_epoch + 1 where id = ?1',
      u.id,
      await pwHash(b.new_password),
    );
    const nu = await first(c.env, 'select id, token_epoch from users where id = ?1', u.id);
    return J({ ok: true }, 200, { 'set-cookie': await session(c.env, nu) });
  });

  // two-factor (authenticator app)
  app.post('/admin-api/2fa/setup', async (c) => {
    const b = await c.req.json().catch(() => ({}));
    const u = await reauth(c, b);
    if (!u) return J({ message: 'Password is wrong.' }, 422);
    if (u.totp_enabled) return J({ message: 'Two-factor is already on.' }, 422);
    const secret = newSecret();
    await run(c.env, 'update users set totp_pending = ?2 where id = ?1', u.id, await encrypt(c.env, secret));
    const uri = otpauth(secret, u.username, ISSUER);
    // The browser draws the QR code from this grid.
    let qr = null;
    for (let t = 4; t <= 12 && !qr; t++) {
      try {
        const q = new QRCode(t, 2);
        q.addData(uri);
        q.make();
        const n = q.getModuleCount();
        qr = Array.from({ length: n }, (_, r) =>
          Array.from({ length: n }, (_, k) => (q.isDark(r, k) ? '1' : '0')).join(''),
        );
      } catch {
        qr = null;
      }
    }
    return J({ secret, otpauth: uri, qr });
  });
  app.post('/admin-api/2fa/enable', async (c) => {
    const b = await c.req.json().catch(() => ({}));
    const u = await first(c.env, 'select * from users where id = ?1', c.get('user').id);
    if (!u.totp_pending) return J({ message: 'Start the setup first.' }, 422);
    const secret = await decrypt(c.env, u.totp_pending);
    const step = await checkTotp(secret, String(b.code ?? '').trim(), 0);
    if (!step) return J({ message: 'That code is not right.' }, 422);
    const codes = Array.from({ length: 8 }, recoveryCode);
    await run(
      c.env,
      'update users set totp_secret = ?2, totp_pending = null, totp_enabled = 1, totp_last_step = ?3, recovery_hashes = ?4, token_epoch = token_epoch + 1 where id = ?1',
      u.id,
      await encrypt(c.env, secret),
      step,
      JSON.stringify(await Promise.all(codes.map((x) => sha256(x)))),
    );
    const nu = await first(c.env, 'select id, token_epoch from users where id = ?1', u.id);
    return J({ ok: true, recovery_codes: codes }, 200, { 'set-cookie': await session(c.env, nu) });
  });
  app.post('/admin-api/2fa/disable', async (c) => {
    const b = await c.req.json().catch(() => ({}));
    const u = await reauth(c, b);
    if (!u) return J({ message: 'Password is wrong.' }, 422);
    if (!u.totp_enabled) return J({ message: 'Two-factor is not on.' }, 422);
    if (!(await checkTotp(await decrypt(c.env, u.totp_secret), String(b.code ?? '').trim(), u.totp_last_step)))
      return J({ message: 'That code is not right.' }, 422);
    await run(
      c.env,
      'update users set totp_secret = null, totp_pending = null, totp_enabled = 0, recovery_hashes = null, token_epoch = token_epoch + 1 where id = ?1',
      u.id,
    );
    const nu = await first(c.env, 'select id, token_epoch from users where id = ?1', u.id);
    return J({ ok: true }, 200, { 'set-cookie': await session(c.env, nu) });
  });

  // people
  const PERSON = {
    display_name: 'req',
    country_code: 'cc',
    website: 'str',
    bio: 'str',
    joined_on: 'date',
    left_on: 'date',
    joined_precision: 'prec',
    left_precision: 'prec',
    use_discord_name: 'bool',
    hide_discord_avatar: 'bool',
  };
  const SOL = {
    title: 'req',
    slug: 'req',
    symptoms: 'str',
    cause: 'str',
    fix: 'req',
    article: 'str',
    meta_description: 'str',
    social_image: 'str',
    edition: 'ed',
    versions: 'str',
    last_verified_on: 'date',
    is_published: 'bool',
  };
  const clean = (body, spec) => {
    const set = [],
      vals = [];
    for (const [k, t] of Object.entries(spec)) {
      if (!(k in body)) continue;
      let v = body[k];
      if (v === '') v = null;
      if (v !== null) {
        if (t === 'bool' && typeof v !== 'boolean') throw new Error(`${k} must be true or false`);
        if (
          t === 'date' &&
          (!/^\d{4}-\d{2}-\d{2}$/.test(v) ||
            Number.isNaN(Date.parse(v + 'T00:00:00Z')) ||
            new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) !== v)
        )
          throw new Error(`${k} must be a real date (YYYY-MM-DD)`);
        const LIM = {
          display_name: 80,
          title: 200,
          slug: 100,
          website: 300,
          meta_description: 300,
          versions: 100,
          social_image: 500,
        };
        if (typeof v === 'string' && LIM[k] && v.length > LIM[k])
          throw new Error(`${k} is too long (max ${LIM[k]} characters)`);
        if (k === 'website' && !/^https?:\/\/[^\s]+$/i.test(v))
          throw new Error('website must start with http:// or https://');
        if (t === 'cc' && !/^[A-Z]{2}$/.test(v)) throw new Error(`${k} must be a 2-letter country code`);
        if (t === 'prec' && !['day', 'month', 'year'].includes(v)) throw new Error(`${k} must be day, month or year`);
        if ((t === 'str' || t === 'req') && (typeof v !== 'string' || v.length > 60000))
          throw new Error(`${k} is invalid`);
        if (t === 'req' && !v.trim()) throw new Error(`${k} is required`);
        if (t === 'ed' && !['java', 'bedrock', 'both'].includes(v))
          throw new Error('edition must be java, bedrock or both');
      } else if (t === 'bool' || t === 'req' || t === 'ed') throw new Error(`${k} is required`);
      vals.push(typeof v === 'boolean' ? (v ? 1 : 0) : v);
      set.push(`${k} = ?${vals.length}`);
    }
    if (!set.length) throw new Error('Nothing to update');
    return { set, vals };
  };
  const bad = (e) => J({ message: e.message }, 422);

  app.get('/admin-api/people', async (c) =>
    J({
      data: await all(
        c.env,
        `select id, display_name, country_code, website, bio, joined_on, left_on, joined_precision, left_precision, use_discord_name, hide_discord_avatar, (discord_id is not null) as has_discord_id, discord_id, discord_username, hidden, (avatar_path is not null) as has_photo, avatar_path, (select group_concat(category_id) from category_person where person_id = people.id) as category_ids from people order by id`,
      ),
    }),
  );
  app.put('/admin-api/people/:id{[0-9]+}', async (c) => {
    let u, body;
    try {
      body = await c.req.json();
      u = clean(body, PERSON);
    } catch (e) {
      return bad(e);
    }
    if (body.joined_on && body.left_on && String(body.left_on) < String(body.joined_on))
      return J({ message: 'The left date is before the joined date. Check both dates.' }, 422);
    const r = await first(
      c.env,
      `update people set ${u.set.join(', ')}, updated_at = datetime('now') where id = ?${u.vals.length + 1} returning id`,
      ...u.vals,
      c.req.param('id'),
    );
    return r ? J({ ok: true }) : J({ message: 'Not found' }, 404);
  });
  const DISCORD_ID = /^[0-9]{17,20}$/;
  const readDiscordId = (v) => {
    const t = v == null ? '' : String(v).trim();
    if (t && !DISCORD_ID.test(t)) throw new Error('A Discord id is 17 to 20 digits.');
    return t || null;
  };
  app.post('/admin-api/people', async (c) => {
    let b, name, did;
    try {
      b = await c.req.json();
      name = typeof b.display_name === 'string' ? b.display_name.trim() : '';
      did = readDiscordId(b.discord_id);
    } catch (e) {
      return bad(e);
    }
    if (!name && !did) return J({ message: 'Enter a name, a Discord id, or both.' }, 422);
    if (name.length > 100) return J({ message: 'The name is longer than 100 characters.' }, 422);
    if (did && (await first(c.env, 'select id from people where discord_id = ?1', did)))
      return J({ message: 'That Discord id is already on the list.' }, 409);
    const lookup = !!(did && c.env.DISCORD_BOT_TOKEN);
    if (!name && !lookup) return J({ message: 'Discord lookup is not set up here, so enter a name.' }, 422);
    const row = await first(
      c.env,
      "insert into people (display_name, discord_id, created_at, updated_at) values (?1, ?2, datetime('now'), datetime('now')) returning id",
      name || 'New person',
      did,
    );
    let note = '';
    if (lookup) {
      await syncDiscord(c.env, 1, row.id);
      const d = await first(c.env, 'select discord_username, discord_global_name from people where id = ?1', row.id);
      const found = d.discord_global_name || d.discord_username;
      if (!name && !found) {
        await run(c.env, 'delete from people where id = ?1', row.id);
        return J({ message: 'Discord did not return that account. Check the id, or enter a name.' }, 422);
      }
      if (!name) await run(c.env, 'update people set display_name = ?2 where id = ?1', row.id, found);
      else if (!found) note = 'Added, but Discord did not return that id yet.';
    }
    return J({ ok: true, id: row.id, note }, 201);
  });
  app.post('/admin-api/people/sync', adminOnly, async (c) => {
    if (!c.env.DISCORD_BOT_TOKEN) return J({ message: 'Discord is not set up here (no bot token).' }, 422);
    return J({ ok: true, result: await syncDiscord(c.env, 10) });
  });
  app.put('/admin-api/people/:id{[0-9]+}/discord', async (c) => {
    let did;
    try {
      did = readDiscordId((await c.req.json()).discord_id);
    } catch (e) {
      return bad(e);
    }
    const id = Number(c.req.param('id'));
    const cur = await first(c.env, 'select id, discord_id from people where id = ?1', id);
    if (!cur) return J({ message: 'Not found' }, 404);
    if (did === cur.discord_id) return J({ ok: true, note: '' });
    if (did && (await first(c.env, 'select id from people where discord_id = ?1 and id <> ?2', did, id)))
      return J({ message: 'That Discord id is already on another person.' }, 409);
    await c.env.DB.batch([
      c.env.DB.prepare(
        "update people set discord_id = ?2, discord_synced_at = null, discord_avatar_hash = null, discord_avatar_path = null, discord_username = null, discord_global_name = null, updated_at = datetime('now') where id = ?1",
      ).bind(id, did),
      c.env.DB.prepare('delete from person_avatars where person_id = ?1').bind(id),
    ]);
    let note = '';
    if (did && c.env.DISCORD_BOT_TOKEN) {
      await syncDiscord(c.env, 1, id);
      const d = await first(c.env, 'select discord_username from people where id = ?1', id);
      if (!d.discord_username) note = 'Saved, but Discord did not return that id.';
    }
    return J({ ok: true, note });
  });
  app.put('/admin-api/people/:id{[0-9]+}/hidden', async (c) => {
    let b;
    try {
      b = await c.req.json();
    } catch (e) {
      return bad(e);
    }
    if (typeof b.hidden !== 'boolean') return J({ message: 'hidden must be true or false.' }, 422);
    const r = await first(
      c.env,
      "update people set hidden = ?2, updated_at = datetime('now') where id = ?1 returning id",
      Number(c.req.param('id')),
      b.hidden ? 1 : 0,
    );
    return r ? J({ ok: true }) : J({ message: 'Not found' }, 404);
  });
  app.delete('/admin-api/people/:id{[0-9]+}', adminOnly, async (c) => {
    const id = Number(c.req.param('id'));
    if (!(await first(c.env, 'select id from people where id = ?1', id))) return J({ message: 'Not found' }, 404);
    await c.env.DB.batch([
      c.env.DB.prepare('update birthdays set person_id = null where person_id = ?1').bind(id),
      c.env.DB.prepare('delete from category_person where person_id = ?1').bind(id),
      c.env.DB.prepare('delete from person_photos where person_id = ?1').bind(id),
      c.env.DB.prepare('delete from person_avatars where person_id = ?1').bind(id),
      c.env.DB.prepare('delete from people where id = ?1').bind(id),
    ]);
    return J({ ok: true });
  });
  app.get('/admin-api/categories', async (c) =>
    J({ data: await all(c.env, 'select id, name, slug, sort_order from categories order by sort_order, name') }),
  );
  app.put('/admin-api/people/:id{[0-9]+}/categories', async (c) => {
    const b = await c.req.json().catch(() => ({}));
    const id = Number(c.req.param('id'));
    if (!Array.isArray(b.ids) || b.ids.some((x) => !Number.isInteger(x)))
      return J({ message: 'ids must be a list of category ids' }, 422);
    if (!(await first(c.env, 'select 1 from people where id = ?1', id))) return J({ message: 'Not found' }, 404);
    const valid = new Set((await all(c.env, 'select id from categories')).map((r) => r.id));
    if (b.ids.some((x) => !valid.has(x))) return J({ message: 'Unknown category.' }, 422);
    await c.env.DB.batch([
      c.env.DB.prepare('delete from category_person where person_id = ?1').bind(id),
      ...[...new Set(b.ids)].map((cid) =>
        c.env.DB.prepare('insert into category_person (category_id, person_id) values (?1, ?2)').bind(cid, id),
      ),
      c.env.DB.prepare("update people set updated_at = datetime('now') where id = ?1").bind(id),
    ]);
    return J({ ok: true });
  });

  // photos (stored in 60 KB pieces, D1 limits a statement to 100 KB)
  // Checks the file structure, not just the first bytes.
  const imgInfo = (u) => {
    const n = u.length,
      dv = new DataView(u.buffer, u.byteOffset, n),
      tag = (o, l) => String.fromCharCode(...u.subarray(o, o + l));
    let r = null;
    if (
      n > 33 &&
      u[0] === 0x89 &&
      tag(1, 3) === 'PNG' &&
      u[4] === 0x0d &&
      u[5] === 0x0a &&
      u[6] === 0x1a &&
      u[7] === 0x0a &&
      tag(12, 4) === 'IHDR' &&
      dv.getUint32(8) === 13 &&
      tag(n - 8, 4) === 'IEND'
    )
      r = { mime: 'image/png', ext: 'png', w: dv.getUint32(16), h: dv.getUint32(20) };
    else if (n > 4 && u[0] === 0xff && u[1] === 0xd8 && u[2] === 0xff) {
      let o = 2,
        e = n;
      while (e > 2 && u[e - 1] === 0) e--;
      if (!(u[e - 2] === 0xff && u[e - 1] === 0xd9)) return null;
      while (o + 4 < n) {
        if (u[o] !== 0xff) {
          o++;
          continue;
        }
        const m = u[o + 1];
        if (m === 0xff) {
          o++;
          continue;
        }
        if (m === 0xd8 || (m >= 0xd0 && m <= 0xd7) || m === 0x01 || m === 0) {
          o += 2;
          continue;
        }
        const len = dv.getUint16(o + 2);
        if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) {
          r = { mime: 'image/jpeg', ext: 'jpg', h: dv.getUint16(o + 5), w: dv.getUint16(o + 7) };
          break;
        }
        if (m === 0xda) break;
        o += 2 + len;
      }
    } else if (n > 10 && (tag(0, 6) === 'GIF87a' || tag(0, 6) === 'GIF89a') && u[n - 1] === 0x3b)
      r = { mime: 'image/gif', ext: 'gif', w: dv.getUint16(6, true), h: dv.getUint16(8, true) };
    else if (n > 30 && tag(0, 4) === 'RIFF' && tag(8, 4) === 'WEBP' && Math.abs(dv.getUint32(4, true) + 8 - n) <= 1) {
      const t = tag(12, 4);
      if (t === 'VP8X')
        r = { w: 1 + (u[24] | (u[25] << 8) | (u[26] << 16)), h: 1 + (u[27] | (u[28] << 8) | (u[29] << 16)) };
      else if (t === 'VP8L' && u[20] === 0x2f) {
        const b = dv.getUint32(21, true);
        r = { w: 1 + (b & 0x3fff), h: 1 + ((b >> 14) & 0x3fff) };
      } else if (t === 'VP8 ' && u[23] === 0x9d && u[24] === 0x01 && u[25] === 0x2a)
        r = { w: dv.getUint16(26, true) & 0x3fff, h: dv.getUint16(28, true) & 0x3fff };
      if (r) r = { mime: 'image/webp', ext: 'webp', ...r };
    }
    return r && r.w > 0 && r.h > 0 && r.w <= 10000 && r.h <= 10000 ? r : null;
  };
  const sniff = imgInfo;
  app.put('/admin-api/people/:id{[0-9]+}/photo', async (c) => {
    const id = Number(c.req.param('id'));
    if (!(await first(c.env, 'select 1 from people where id = ?1', id))) return J({ message: 'Not found' }, 404);
    const buf = new Uint8Array(await c.req.arrayBuffer());
    if (!buf.length) return J({ message: 'No file received.' }, 422);
    if (buf.length > 1024 * 1024) return J({ message: 'The photo must be 1 MB or smaller.' }, 422);
    const kind = sniff(buf);
    if (!kind) return J({ message: 'That file is not a valid PNG, JPEG, GIF or WebP image.' }, 422);
    let s = '';
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    const data = btoa(s);
    const key = `${randHex(12)}.${kind.ext}`;
    const D = c.env.DB;
    const st = [
      D.prepare('delete from person_photos where person_id = ?1').bind(id),
      D.prepare("insert into person_photos (person_id, key, mime, image) values (?1, ?2, ?3, '')").bind(
        id,
        key,
        kind.mime,
      ),
    ];
    for (let i = 0; i < data.length; i += 60000)
      st.push(
        D.prepare('update person_photos set image = image || ?2 where person_id = ?1').bind(
          id,
          data.slice(i, i + 60000),
        ),
      );
    st.push(
      D.prepare("update people set avatar_path = ?2, updated_at = datetime('now') where id = ?1").bind(
        id,
        `avatars/${key}`,
      ),
    );
    await D.batch(st);
    return J({ ok: true, avatar_path: `avatars/${key}` });
  });
  app.delete('/admin-api/people/:id{[0-9]+}/photo', async (c) => {
    const id = Number(c.req.param('id'));
    await c.env.DB.batch([
      c.env.DB.prepare('delete from person_photos where person_id = ?1').bind(id),
      c.env.DB.prepare("update people set avatar_path = null, updated_at = datetime('now') where id = ?1").bind(id),
    ]);
    return J({ ok: true });
  });
  app.get('/storage/avatars/:key{[a-f0-9]{24}\\.(?:png|jpg|gif|webp)}', async (c) => {
    const r = await first(c.env, 'select mime, image from person_photos where key = ?1', c.req.param('key'));
    if (!r)
      return new Response(JSON.stringify({ message: 'Not found.' }), {
        status: 404,
        headers: { 'content-type': 'application/json' },
      });
    const bin = Uint8Array.from(atob(r.image), (ch) => ch.charCodeAt(0));
    return new Response(bin, {
      headers: {
        'content-type': r.mime,
        'cache-control': 'public, max-age=31536000, immutable',
        'x-content-type-options': 'nosniff',
        'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
        'access-control-allow-origin': '*',
      },
    });
  });

  // solutions
  const solClean = (b) => {
    if (b.meta_description != null && String(b.meta_description).length > 300)
      throw new Error('The meta description can have up to 300 characters.');
    if (b.social_image && !isOwnImage(b.social_image)) throw new Error('The social image must be one uploaded here.');
    if (b.slug !== undefined && !/^[a-z0-9-]{1,255}$/.test(b.slug))
      throw new Error('slug must be lowercase letters, numbers and dashes');
    return clean(b, SOL);
  };
  app.get('/admin-api/solutions', async (c) =>
    J({ data: await all(c.env, 'select id, title, slug, edition, is_published from solutions order by id') }),
  );
  const solTags = async (env, id) =>
    (
      await all(
        env,
        'select t.name from solution_tag st join tags t on t.id = st.tag_id where st.solution_id = ?1 order by t.name',
        id,
      )
    ).map((x) => x.name);
  app.get('/admin-api/solutions/:id{[0-9]+}', async (c) => {
    const r = await first(
      c.env,
      'select id, title, slug, symptoms, cause, fix, article, meta_description, social_image, edition, versions, last_verified_on, is_published, updated_at from solutions where id = ?1',
      c.req.param('id'),
    );
    return r ? J({ data: { ...r, tags: await solTags(c.env, r.id) } }) : J({ message: 'Not found' }, 404);
  });
  // Same markdown renderer as the public pages.
  app.post('/admin-api/preview', async (c) => {
    const b = await c.req.json().catch(() => ({}));
    const one = (t) => (typeof t === 'string' && t.trim() && t.length <= 60000 ? renderMd(t) : null);
    return J({ html: { symptoms: one(b.symptoms), cause: one(b.cause), fix: one(b.fix), article: one(b.article) } });
  });
  app.get('/admin-api/tags', async (c) =>
    J({ data: (await all(c.env, 'select name from tags order by name')).map((x) => x.name) }),
  );
  const tagSlug = (n) =>
    n
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60);
  const cleanTags = (t) => {
    if (!Array.isArray(t)) throw new Error('tags must be a list');
    const out = new Map();
    for (const x of t) {
      const n = String(x).trim().replace(/\s+/g, ' ');
      if (!n) continue;
      if (n.length > 40) throw new Error('A tag can have up to 40 characters.');
      const sl = tagSlug(n);
      if (!sl) throw new Error('Tags need letters or numbers.');
      out.set(sl, n);
    }
    if (out.size > 20) throw new Error('Up to 20 tags.');
    return [...out];
  };
  const saveTags = async (env, id, tags) => {
    const st = [env.DB.prepare('delete from solution_tag where solution_id = ?1').bind(id)];
    for (const [sl, n] of tags) {
      st.push(env.DB.prepare('insert into tags (name, slug) values (?1, ?2) on conflict(slug) do nothing').bind(n, sl));
      st.push(
        env.DB.prepare(
          'insert or ignore into solution_tag (solution_id, tag_id) select ?1, id from tags where slug = ?2',
        ).bind(id, sl),
      );
    }
    await env.DB.batch(st);
  };
  const snapshot = async (env, id, who) => {
    const r = await first(
      env,
      'select title, slug, symptoms, cause, fix, article, meta_description, social_image, edition, versions, last_verified_on, is_published from solutions where id = ?1',
      id,
    );
    if (!r) return;
    const ins = await first(
      env,
      'insert into solution_revisions (solution_id, ts, username, data) values (?1, ?2, ?3, ?4) returning id',
      id,
      now(),
      who,
      JSON.stringify({ ...r, tags: await solTags(env, id) }),
    );
    await run(
      env,
      'delete from solution_revisions where solution_id = ?1 and id not in (select id from solution_revisions where solution_id = ?1 order by id desc limit 50)',
      id,
    );
    return ins?.id;
  };
  app.get('/admin-api/solutions/:id{[0-9]+}/revisions', async (c) =>
    J({
      data: await all(
        c.env,
        'select id, ts, username, length(data) as size from solution_revisions where solution_id = ?1 order by id desc',
        c.req.param('id'),
      ),
    }),
  );
  app.get('/admin-api/solutions/:id{[0-9]+}/revisions/:rid{[0-9]+}', async (c) => {
    const r = await first(
      c.env,
      'select id, ts, username, data from solution_revisions where id = ?1 and solution_id = ?2',
      c.req.param('rid'),
      c.req.param('id'),
    );
    return r
      ? J({ data: { id: r.id, ts: r.ts, username: r.username, ...JSON.parse(r.data) } })
      : J({ message: 'Not found' }, 404);
  });
  app.post('/admin-api/solutions/:id{[0-9]+}/revisions/:rid{[0-9]+}/restore', async (c) => {
    const id = Number(c.req.param('id'));
    const r = await first(
      c.env,
      'select data from solution_revisions where id = ?1 and solution_id = ?2',
      c.req.param('rid'),
      id,
    );
    if (!r) return J({ message: 'Not found' }, 404);
    const d = JSON.parse(r.data);
    if (!(await first(c.env, 'select 1 as x from solutions where id = ?1', id)))
      return J({ message: 'Not found' }, 404);
    await snapshot(c.env, id, c.get('user').username);
    try {
      await run(
        c.env,
        "update solutions set title = ?2, slug = ?3, symptoms = ?4, cause = ?5, fix = ?6, article = ?7, edition = ?8, versions = ?9, last_verified_on = ?10, is_published = ?11, meta_description = ?12, social_image = ?13, updated_at = datetime('now') where id = ?1",
        id,
        d.title,
        d.slug,
        d.symptoms ?? null,
        d.cause ?? null,
        d.fix,
        d.article ?? null,
        d.edition,
        d.versions ?? null,
        d.last_verified_on ?? null,
        d.is_published ? 1 : 0,
        d.meta_description ?? null,
        d.social_image ?? null,
      );
    } catch (e) {
      return slugTaken(e)
        ? J({ message: 'The slug of that version is now used by another solution.' }, 422)
        : J({ message: 'Server Error' }, 500);
    }
    await saveTags(c.env, id, cleanTags(d.tags ?? []));
    return J({ ok: true });
  });

  // Article images: stored in D1, up to 700 KB each.
  const IMG_TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };
  const sniffImg = (b) =>
    b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47
      ? 'image/png'
      : b[0] === 0xff && b[1] === 0xd8
        ? 'image/jpeg'
        : b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46
          ? 'image/gif'
          : b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57 && b[9] === 0x45
            ? 'image/webp'
            : null;
  app.post('/admin-api/images', async (c) => {
    if (!(await rateOk(c.env, 'img:' + c.get('user').id, 30, 60)))
      return J({ message: 'Too many uploads. Wait a minute.' }, 429);
    const buf = new Uint8Array(await c.req.arrayBuffer());
    if (!buf.length) return J({ message: 'No file received.' }, 422);
    if (buf.length > 700000)
      return J({ message: 'Images can be up to 700 KB. Smaller photos are resized in the browser first.' }, 413);
    const info = imgInfo(buf);
    if (!info) return J({ message: 'That file is not a valid PNG, JPEG, GIF or WebP image.' }, 422);
    const mime = info.mime;
    let s = '';
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    const b64 = btoa(s);
    const key = randHex(12) + '.' + IMG_TYPES[mime];
    const st = [
      c.env.DB.prepare(
        "insert into solution_images (key, mime, bytes, image, created_by, created_at) values (?1, ?2, ?3, '', ?4, datetime('now'))",
      ).bind(key, mime, buf.length, c.get('user').username),
    ];
    for (let i = 0; i < b64.length; i += 60000)
      st.push(
        c.env.DB.prepare('update solution_images set image = image || ?2 where key = ?1').bind(
          key,
          b64.slice(i, i + 60000),
        ),
      );
    await c.env.DB.batch(st);
    return J({ url: `${imageOrigin()}/api/images/${key}`, bytes: buf.length }, 201);
  });
  const slugTaken = (e) => /UNIQUE/i.test(e.message);
  app.post('/admin-api/solutions', async (c) => {
    let u, tags;
    try {
      const b = await c.req.json();
      for (const k of ['title', 'slug', 'fix']) if (!b[k]) throw new Error(`${k} is required`);
      b.edition ??= 'both';
      b.is_published ??= false;
      u = solClean(b);
      tags = b.tags === undefined ? null : cleanTags(b.tags);
    } catch (e) {
      return bad(e);
    }
    const cols = u.set.map((x) => x.split(' = ')[0]);
    try {
      const r = await first(
        c.env,
        `insert into solutions (${cols.join(', ')}, created_at, updated_at) values (${u.vals.map((_, i) => '?' + (i + 1)).join(', ')}, datetime('now'), datetime('now')) returning id`,
        ...u.vals,
      );
      if (tags) await saveTags(c.env, r.id, tags);
      await snapshot(c.env, r.id, c.get('user').username);
      return J({ id: r.id }, 201);
    } catch (e) {
      return slugTaken(e) ? J({ message: 'That slug is already taken.' }, 422) : J({ message: 'Server Error' }, 500);
    }
  });
  app.put('/admin-api/solutions/:id{[0-9]+}', async (c) => {
    let u, tags, b;
    try {
      b = await c.req.json();
      u = solClean(b);
      tags = b.tags === undefined ? null : cleanTags(b.tags);
    } catch (e) {
      return bad(e);
    }
    const id = Number(c.req.param('id'));
    if (!(await first(c.env, 'select 1 as x from solutions where id = ?1', id)))
      return J({ message: 'Not found' }, 404);
    if (typeof b.base_updated_at === 'string') {
      const cur = await first(c.env, 'select updated_at from solutions where id = ?1', id);
      if (cur && cur.updated_at !== b.base_updated_at && !b.force)
        return J(
          {
            message: 'Someone saved this solution after you opened it. Reload it, or save again to overwrite.',
            conflict: true,
          },
          409,
        );
    }
    if (typeof b.base_updated_at !== 'string' && !b.force)
      return J(
        { message: "Reload this solution before saving, so nobody else's changes are lost.", conflict: true },
        428,
      );
    const revId = await snapshot(c.env, id, c.get('user').username);
    try {
      if (u.set.length) {
        // The version check is part of the UPDATE, so two saves from the same base cannot both win.
        const guard = typeof b.base_updated_at === 'string' && !b.force;
        const n = u.vals.length;
        const won = await first(
          c.env,
          `update solutions set ${u.set.join(', ')}, updated_at = strftime('%Y-%m-%d %H:%M:%f', 'now') where id = ?${n + 1}${guard ? ` and updated_at = ?${n + 2}` : ''} returning id`,
          ...u.vals,
          id,
          ...(guard ? [b.base_updated_at] : []),
        );
        if (!won) {
          if (revId) await run(c.env, 'delete from solution_revisions where id = ?1', revId);
          return J(
            {
              message: 'Someone saved this solution after you opened it. Reload it, or save again to overwrite.',
              conflict: true,
            },
            409,
          );
        }
      }
    } catch (e) {
      return slugTaken(e) ? J({ message: 'That slug is already taken.' }, 422) : J({ message: 'Server Error' }, 500);
    }
    if (tags) await saveTags(c.env, id, tags);
    const cur = await first(c.env, 'select updated_at from solutions where id = ?1', id);
    return J({ ok: true, updated_at: cur.updated_at });
  });
  app.delete('/admin-api/solutions/:id{[0-9]+}', async (c) => {
    const r = await first(c.env, 'delete from solutions where id = ?1 returning id', c.req.param('id'));
    if (r) await run(c.env, 'delete from solution_revisions where solution_id = ?1', c.req.param('id'));
    return r ? J({ ok: true }) : J({ message: 'Not found' }, 404);
  });

  // admin only: categories, users, invitations
  app.post('/admin-api/categories', adminOnly, async (c) => {
    const b = await c.req.json().catch(() => ({}));
    if (!b.name || !/^[a-z0-9-]{1,100}$/.test(b.slug ?? ''))
      return J({ message: 'Name and a slug (lowercase, dashes) are required.' }, 422);
    try {
      const r = await first(
        c.env,
        'insert into categories (name, slug, sort_order) values (?1, ?2, ?3) returning id',
        String(b.name).slice(0, 100),
        b.slug,
        Number.isInteger(b.sort_order) ? b.sort_order : 0,
      );
      return J({ id: r.id }, 201);
    } catch (e) {
      return slugTaken(e) ? J({ message: 'That slug is already taken.' }, 422) : J({ message: 'Server Error' }, 500);
    }
  });
  app.put('/admin-api/categories/order', adminOnly, async (c) => {
    const b = await c.req.json().catch(() => ({}));
    const ids = Array.isArray(b.ids) ? b.ids.map(Number) : [];
    const have = (await all(c.env, 'select id from categories')).map((r) => r.id).sort((x, y) => x - y);
    if (ids.length !== have.length || [...ids].sort((x, y) => x - y).some((v, i) => v !== have[i]))
      return J({ message: 'The list of categories changed. Reload and try again.' }, 409);
    await c.env.DB.batch(
      ids.map((id, i) => c.env.DB.prepare('update categories set sort_order = ?2 where id = ?1').bind(id, i + 1)),
    );
    return J({ ok: true });
  });
  app.put('/admin-api/categories/:id{[0-9]+}', adminOnly, async (c) => {
    const b = await c.req.json().catch(() => ({}));
    if (!b.name || !/^[a-z0-9-]{1,100}$/.test(b.slug ?? ''))
      return J({ message: 'Name and a slug (lowercase, dashes) are required.' }, 422);
    try {
      const r = await first(
        c.env,
        'update categories set name = ?2, slug = ?3, sort_order = ?4 where id = ?1 returning id',
        c.req.param('id'),
        String(b.name).slice(0, 100),
        b.slug,
        Number.isInteger(b.sort_order) ? b.sort_order : 0,
      );
      return r ? J({ ok: true }) : J({ message: 'Not found' }, 404);
    } catch (e) {
      return slugTaken(e) ? J({ message: 'That slug is already taken.' }, 422) : J({ message: 'Server Error' }, 500);
    }
  });
  app.delete('/admin-api/categories/:id{[0-9]+}', adminOnly, async (c) => {
    if (!(await first(c.env, 'select 1 x from categories where id = ?1', c.req.param('id'))))
      return J({ message: 'Not found' }, 404);
    const n = await first(c.env, 'select count(*) n from category_person where category_id = ?1', c.req.param('id'));
    if (n.n > 0) return J({ message: 'Move the people out of this category first.' }, 422);
    await run(c.env, 'delete from categories where id = ?1', c.req.param('id'));
    return J({ ok: true });
  });

  app.get('/admin-api/audit', adminOnly, async (c) =>
    J({
      data: await all(
        c.env,
        'select id, ts, username, method, path, status, fields from audit_log order by id desc limit 200',
      ),
    }),
  );
  app.get('/admin-api/users', adminOnly, async (c) =>
    J({ data: await all(c.env, 'select id, username, role, totp_enabled, created_at from users order by id') }),
  );
  app.put('/admin-api/users/:id{[0-9]+}', adminOnly, async (c) => {
    const b = await c.req.json().catch(() => ({}));
    const id = Number(c.req.param('id'));
    if (!['admin', 'editor'].includes(b.role)) return J({ message: 'role must be admin or editor' }, 422);
    if (id === c.get('user').id && b.role !== 'admin')
      return J({ message: 'You cannot remove your own admin role.' }, 422);
    const r = await first(
      c.env,
      'update users set role = ?2, token_epoch = token_epoch + 1 where id = ?1 returning id',
      id,
      b.role,
    );
    return r ? J({ ok: true }) : J({ message: 'Not found' }, 404);
  });
  app.delete('/admin-api/users/:id{[0-9]+}', adminOnly, async (c) => {
    const id = Number(c.req.param('id'));
    if (id === c.get('user').id) return J({ message: 'You cannot delete yourself.' }, 422);
    const r = await first(c.env, 'delete from users where id = ?1 returning id', id);
    return r ? J({ ok: true }) : J({ message: 'Not found' }, 404);
  });

  const invLink = async (c, row) => `${new URL(c.req.url).origin}/admin#invite=${await decrypt(c.env, row.token_enc)}`;
  app.get('/admin-api/invitations', adminOnly, async (c) =>
    J({
      data: await all(
        c.env,
        'select i.id, i.label, i.role, i.expires_at, i.used_at, cu.username as created_by, uu.username as used_by from invitations i left join users cu on cu.id = i.created_by left join users uu on uu.id = i.used_by order by i.id desc',
      ),
    }),
  );
  app.post('/admin-api/invitations', adminOnly, async (c) => {
    const b = await c.req.json().catch(() => ({}));
    const role = b.role ?? 'editor',
      days = b.expires_in_days ?? 7;
    if (!['admin', 'editor'].includes(role)) return J({ message: 'role must be admin or editor' }, 422);
    if (![1, 7, 30].includes(days)) return J({ message: 'expires_in_days must be 1, 7 or 30' }, 422);
    const token = randHex(32);
    const r = await first(
      c.env,
      "insert into invitations (label, role, token_hash, token_enc, expires_at, created_by, created_at) values (?1, ?2, ?3, ?4, ?5, ?6, datetime('now')) returning id",
      b.label ? String(b.label).slice(0, 100) : null,
      role,
      await sha256(token),
      await encrypt(c.env, token),
      now() + days * 86400,
      c.get('user').id,
    );
    return J({ id: r.id, link: `${new URL(c.req.url).origin}/admin#invite=${token}` }, 201);
  });
  app.get('/admin-api/invitations/:id{[0-9]+}/link', adminOnly, async (c) => {
    const row = await first(
      c.env,
      'select token_enc, used_at, expires_at from invitations where id = ?1',
      c.req.param('id'),
    );
    if (!row) return J({ message: 'Not found' }, 404);
    if (row.used_at || row.expires_at < now()) return J({ message: 'This invitation is used or expired.' }, 422);
    return J({ link: await invLink(c, row) });
  });
  app.delete('/admin-api/invitations/:id{[0-9]+}', adminOnly, async (c) => {
    await run(c.env, 'delete from invitations where id = ?1', c.req.param('id'));
    return J({ ok: true });
  });

  // password recovery without email
  // An admin can make a one-time reset link, or a user with 2FA can reset with a recovery code.
  // Neither signs anyone in.
  const auditAs = (env, u, method, path, note) =>
    run(
      env,
      'insert into audit_log (ts, user_id, username, method, path, status, fields) values (?1, ?2, ?3, ?4, ?5, 200, ?6)',
      now(),
      u.id,
      u.username,
      method,
      path,
      note,
    );
  const setPassword = async (env, uid, pw) =>
    run(
      env,
      'update users set password = ?2, token_epoch = token_epoch + 1, failed_attempts = 0, locked_until = 0 where id = ?1',
      uid,
      await pwHash(pw),
    );
  app.post('/admin-api/users/:id{[0-9]+}/reset-link', adminOnly, async (c) => {
    const id = Number(c.req.param('id'));
    const t = await first(c.env, 'select id, username from users where id = ?1', id);
    if (!t) return J({ message: 'Not found' }, 404);
    await run(c.env, 'delete from password_resets where user_id = ?1', id);
    const token = randHex(32);
    await run(
      c.env,
      "insert into password_resets (user_id, token_hash, expires_at, created_by, created_at) values (?1, ?2, ?3, ?4, datetime('now'))",
      id,
      await sha256(token),
      now() + 86400,
      c.get('user').id,
    );
    await auditAs(c.env, c.get('user'), 'POST', `/admin-api/users/${id}/reset-link`, 'reset link for ' + t.username);
    return J(
      { link: `${new URL(c.req.url).origin}/admin#reset=${token}`, username: t.username, expires_in_hours: 24 },
      201,
    );
  });
  const findReset = async (env, token) => {
    if (!/^[a-f0-9]{64}$/.test(String(token))) return null;
    const r = await first(
      env,
      'select r.id, r.user_id, u.username from password_resets r join users u on u.id = r.user_id where r.token_hash = ?1 and r.used_at is null and r.expires_at > ?2',
      await sha256(token),
      now(),
    );
    return r ?? null;
  };
  app.post('/admin-api/reset-info', async (c) => {
    if (!(await rateOk(c.env, 'resetinfo:' + (c.req.header('cf-connecting-ip') ?? 'x'), 20, 60)))
      return J({ message: 'Too many attempts. Try again in a minute.' }, 429);
    const b = await c.req.json().catch(() => ({}));
    const r = await findReset(c.env, b.token);
    return r
      ? J({ ok: true, username: r.username })
      : J({ message: 'This reset link is invalid, used or expired.' }, 422);
  });
  app.post('/admin-api/reset', async (c) => {
    if (!(await rateOk(c.env, 'reset:' + (c.req.header('cf-connecting-ip') ?? 'x'), 10, 60)))
      return J({ message: 'Too many attempts. Try again in a minute.' }, 429);
    const b = await c.req.json().catch(() => ({}));
    const r = await findReset(c.env, b.token);
    if (!r) return J({ message: 'This reset link is invalid, used or expired.' }, 422);
    {
      const ru = await first(c.env, 'select username from users where id = ?1', r.user_id);
      const pe = await pwFull(b.password, ru?.username);
      if (pe) return J({ message: pe }, 422);
    }
    const used = await first(
      c.env,
      'update password_resets set used_at = ?2 where id = ?1 and used_at is null returning id',
      r.id,
      now(),
    );
    if (!used) return J({ message: 'This reset link is invalid, used or expired.' }, 422);
    await setPassword(c.env, r.user_id, b.password);
    await auditAs(
      c.env,
      { id: r.user_id, username: r.username },
      'POST',
      '/admin-api/reset',
      'password reset with a link',
    );
    return J({ ok: true });
  });
  app.post('/admin-api/recover', async (c) => {
    const ip = c.req.header('cf-connecting-ip') ?? 'x';
    if (!(await rateOk(c.env, 'recover:' + ip, 6, 60)))
      return J({ message: 'Too many attempts. Try again in a minute.' }, 429);
    const b = await c.req.json().catch(() => ({}));
    if (c.env.TURNSTILE_SECRET && !(await turnstileOk(c.env, b.turnstile, ip)))
      return J({ message: 'Please complete the human check and try again.' }, 422);
    const bad = () => J({ message: 'That username and recovery code do not match.' }, 422);
    const code = String(b.code ?? '')
      .trim()
      .toLowerCase();
    const u = await first(c.env, 'select * from users where lower(username) = lower(?1)', String(b.username ?? ''));
    {
      const pe = await pwFull(b.password, String(b.username ?? ''));
      if (pe) return J({ message: pe }, 422);
    }
    if (!u || !u.totp_enabled || !/^[0-9a-f]{6}-[0-9a-f]{6}$/.test(code)) {
      await bcrypt.compare('x', DUMMY);
      return bad();
    }
    if (u.locked_until > now()) return J({ message: 'Too many failed attempts. Try again in 15 minutes.' }, 429);
    const hashes = JSON.parse(u.recovery_hashes ?? '[]');
    const h = await sha256(code);
    if (!hashes.includes(h)) {
      await failure(c.env, u);
      return bad();
    }
    await run(
      c.env,
      'update users set recovery_hashes = ?2 where id = ?1',
      u.id,
      JSON.stringify(hashes.filter((x) => x !== h)),
    );
    await setPassword(c.env, u.id, b.password);
    await auditAs(c.env, u, 'POST', '/admin-api/recover', 'password reset with a recovery code');
    return J({ ok: true, codes_left: hashes.length - 1 });
  });

  // Public: check an invitation, then accept it.
  const findInvite = async (env, token) => {
    if (!/^[a-f0-9]{64}$/.test(String(token))) return null;
    const r = await first(env, 'select * from invitations where token_hash = ?1', await sha256(token));
    return r && !r.used_at && r.expires_at > now() ? r : null;
  };
  app.post('/admin-api/invite-info', async (c) => {
    const b = await c.req.json().catch(() => ({}));
    const inv = await findInvite(c.env, b.token);
    return inv
      ? J({ ok: true, role: inv.role, label: inv.label })
      : J({ message: 'This invitation is invalid, used or expired.' }, 422);
  });
  app.post('/admin-api/accept', async (c) => {
    const ip = c.req.header('cf-connecting-ip') ?? 'x';
    const f = ipFails.get('a' + ip) ?? { n: 0, t: Date.now() };
    if (f.n >= 10 && Date.now() - f.t < 60000) return J({ message: 'Too many attempts. Try again in a minute.' }, 429);
    const b = await c.req.json().catch(() => ({}));
    const inv = await findInvite(c.env, b.token);
    if (!inv) {
      ipFails.set('a' + ip, { n: f.n + 1, t: f.n ? f.t : Date.now() });
      return J({ message: 'This invitation is invalid, used or expired.' }, 422);
    }
    if (!USERNAME.test(String(b.username ?? '')))
      return J({ message: USERNAME_MSG, errors: { username: [USERNAME_MSG] } }, 422);
    {
      const pe = await pwFull(b.password, b.username);
      if (pe) return J({ message: pe }, 422);
    }
    if (await first(c.env, 'select 1 from users where lower(username) = lower(?1)', b.username))
      return J({ message: 'That username is taken.' }, 422);
    const hash = await pwHash(b.password);
    try {
      const u = await first(
        c.env,
        "insert into users (username, password, role, created_at) values (?1, ?2, ?3, datetime('now')) returning id, token_epoch",
        b.username,
        hash,
        inv.role,
      );
      const used = await first(
        c.env,
        'update invitations set used_at = ?2, used_by = ?3 where id = ?1 and used_at is null returning id',
        inv.id,
        now(),
        u.id,
      );
      if (!used) {
        await run(c.env, 'delete from users where id = ?1', u.id);
        return J({ message: 'This invitation is invalid, used or expired.' }, 422);
      }
      return J({ ok: true }, 200, { 'set-cookie': await session(c.env, u) });
    } catch (e) {
      return /UNIQUE/i.test(e.message)
        ? J({ message: 'That username is taken.' }, 422)
        : J({ message: 'Server Error' }, 500);
    }
  });
}
