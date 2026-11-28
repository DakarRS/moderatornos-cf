// Auth screens: login, recovery, reset, 2FA, session accept.
export default `  return new Promise((res) => { const go = () => { TS = null; window.turnstile.render(box, { sitekey: site, callback: (t) => { TS = t; } }); res(); };
    if (window.turnstile) return go(); const iv = setInterval(() => { if (window.turnstile) { clearInterval(iv); go(); } }, 30); setTimeout(() => clearInterval(iv), 20000); });
}
const SITEKEY = () => (document.querySelector('meta[name=ts-sitekey]') || {}).content || '';
async function login(msg) {
  mode(true, 'Sign in');
  const box = el('div', {});
  app.replaceChildren(el('form', { onsubmit: async (e) => { e.preventDefault(); const f = e.target; if (!f.username.value || !f.password.value) { say('Enter your username and password.', true); (f.username.value ? f.password : f.username).focus(); return; } const gb = f.querySelector('button:not([type=button])'); gb.disabled = true; gb.textContent = 'Signing in...'; try { const r = await api('POST', '/login', { username: f.username.value, password: f.password.value, turnstile: TS }); if (r.needs_2fa) return twofa(r.pending); await start(); } catch (x) { gb.disabled = false; gb.textContent = 'Log in'; say(x.message, true); if (window.turnstile) { TS = null; window.turnstile.reset(); } } } },
    field('Username', el('input', { type: 'text', name: 'username', autocomplete: 'username' })), field('Password', el('input', { type: 'password', name: 'password', autocomplete: 'current-password' })), box, el('button', {}, 'Log in'), el('p', { class: 'alt' }, el('a', { href: '#recover', onclick: (e) => { e.preventDefault(); recover(); } }, 'Forgot your password?'))));
  if (msg) say(msg);
  if (SITEKEY()) loadTurnstile(SITEKEY(), box); else { try { const cfg = await api('GET', '/config'); if (cfg.turnstile_sitekey) await loadTurnstile(cfg.turnstile_sitekey, box); } catch {} }
}

function recover() {
  mode(true, 'Reset password');
  const box = el('div', {});
  let fm; const pwf = pwField('New password', () => (fm ? fm.username.value : ''), () => { if (fm) fm.querySelector('.go').disabled = !pwf.ok(); });
  fm = (el('form', { onsubmit: async (e) => { e.preventDefault(); const f = e.target; if (!pwf.ok()) return; try { await api('POST', '/recover', { username: f.username.value, code: f.code.value, password: f.password.value, turnstile: TS }); login('Password changed. Log in with the new password.'); } catch (x) { say(x.message, true); if (window.turnstile) { TS = null; window.turnstile.reset(); } } } },
    el('p', {}, 'Use one of the recovery codes you saved when you turned on two-factor sign-in. Each code works once. No codes, or no 2FA? Ask an admin for a reset link.'),
    field('Username', el('input', { type: 'text', name: 'username', autocomplete: 'username' })), field('Recovery code (like a1b2c3-d4e5f6)', el('input', { type: 'text', name: 'code', autocomplete: 'off', spellcheck: 'false' })), pwf.node, box, el('button', { class: 'go', disabled: true }, 'Set new password'),
    el('p', { class: 'alt' }, el('a', { href: '#', onclick: (e) => { e.preventDefault(); login(); } }, 'Back to sign in'))));
  fm.username.addEventListener('input', () => pwf.update());
  app.replaceChildren(fm);
  if (SITEKEY()) loadTurnstile(SITEKEY(), box); else api('GET', '/config').then((cfg) => { if (cfg.turnstile_sitekey) return loadTurnstile(cfg.turnstile_sitekey, box); }).catch(() => {});
}
function resetPage(token) {
  mode(true, 'Reset password');
  api('POST', '/reset-info', { token }).then((i) => {
    let fm; const sync = () => { if (fm) fm.querySelector('.go').disabled = !(pwf.ok() && fm.again.value === fm.password.value); };
    const pwf = pwField('New password', () => i.username, sync);
    fm = el('form', { onsubmit: async (e) => { e.preventDefault(); const f = e.target; if (!pwf.ok()) return; if (f.password.value !== f.again.value) return say('The two passwords differ.', true); try { await api('POST', '/reset', { token, password: f.password.value }); history.replaceState(null, '', '/admin'); login('Password changed. Log in with the new password.'); } catch (x) { say(x.message, true); } } },
      el('h2', {}, 'New password for ' + i.username), pwf.node, field('Repeat it', el('input', { type: 'password', name: 'again', autocomplete: 'new-password' })), el('button', { class: 'go', disabled: true }, 'Set new password'));
    fm.again.addEventListener('input', sync);
    app.replaceChildren(fm);
  }).catch((x) => { app.replaceChildren(el('div', { class: 'msg err', role: 'alert' }, x.message, ' Ask an admin for a new link.'), el('a', { href: '/admin' }, 'Back to sign in')); });
}
function twofa(pending) {
  mode(true, 'Sign in');
  app.replaceChildren(el('form', { onsubmit: async (e) => { e.preventDefault(); try { await api('POST', '/login/2fa', { pending, code: e.target.code.value }); await start(); } catch (x) { say(x.message, true); if (/expired/.test(x.message)) login(); } } },
    el('h2', {}, 'Two-factor code'), field('Code from your authenticator app, or a recovery code', el('input', { type: 'text', name: 'code', autocomplete: 'one-time-code' })), el('button', {}, 'Verify')));
}
async function start() { ME = await api('GET', '/me'); const t = location.hash.slice(1); show(TABS().includes(t) ? t : 'people'); }
function accept(token) {
  mode(true, 'Join Moderatornos');
  api('POST', '/invite-info', { token }).then((i) => {
    let fm; const pwf = pwField('Password', () => (fm ? fm.username.value : ''), () => { if (fm) fm.querySelector('.go').disabled = !pwf.ok(); });
    fm = el('form', { onsubmit: async (e) => { e.preventDefault(); const f = e.target; if (!pwf.ok()) return; try { await api('POST', '/accept', { token, username: f.username.value, password: f.password.value }); history.replaceState(null, '', '/admin'); await start(); } catch (x) { say(x.message, true); } } },
      el('h2', {}, 'Accept invitation (' + i.role + ')'), field('Username', el('input', { type: 'text', name: 'username', autocomplete: 'username' })), pwf.node, el('button', { class: 'go', disabled: true }, 'Create account'));
    fm.username.addEventListener('input', () => pwf.update());
    app.replaceChildren(fm);
  }).catch((x) => { app.replaceChildren(el('div', { class: 'msg err', role: 'alert' }, x.message, ' Ask the person who invited you for a new link.'), el('a', { href: '/' }, 'Back to the site')); });
}
let CUR = '';
const nm0 = (t) => (document.getElementById('ttl') || {}).textContent;
const TABS = () => ['people', 'solutions'].concat(ME && ME.role === 'admin' ? ['categories', 'users', 'invitations', 'audit', 'birthdays'] : [], ['account']);
window.addEventListener('hashchange', () => { const t = location.hash.slice(1); if (ME && ME.username && t !== CUR && !/^(invite|reset|recover|styleguide)/.test(t)) show(TABS().includes(t) ? t : 'people'); });
`;
