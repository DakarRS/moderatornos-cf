// Theme button, same as the public site: one icon button, Moon in light and Sun in dark.
// Shares the public site's localStorage key (theme = dark or light). No saved value means dark (the default).
// Runs in the head so the page never flashes the wrong theme.
export default `(function () {
  var K = 'theme', root = document.documentElement;
  var MOON = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401"/></svg>';
  var SUN = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>';
  function saved() { try { var v = localStorage.getItem(K); return v === 'light' || v === 'dark' ? v : null; } catch (e) { return null; } }
  function dark() { var v = saved(); return v ? v === 'dark' : true; }
  function apply() { root.setAttribute('data-theme', dark() ? 'dark' : 'light'); }
  function paint(b) { var d = dark(); b.innerHTML = d ? SUN : MOON; b.setAttribute('aria-label', d ? 'Switch to light mode' : 'Switch to dark mode'); }
  apply();
  document.addEventListener('DOMContentLoaded', function () {
    var b = document.getElementById('theme'); if (!b) return;
    paint(b);
    b.addEventListener('click', function () { var next = dark() ? 'light' : 'dark'; try { localStorage.setItem(K, next); } catch (e) {} apply(); paint(b); });
  });
})();
`;
