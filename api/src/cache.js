// Edge cache for the public API. The cache key includes a data version from D1; writes bump it.
let mem = { v: 0, t: 0, at: 0 };
const TTL_MS = 5000;
export async function dataVersion(env) {
  if (Date.now() - mem.t < TTL_MS) return mem.v;
  const r = await env.DB.prepare('select v, at from data_version where id = 1').first();
  mem = { v: r ? r.v : 0, t: Date.now(), at: r ? r.at : 0 };
  return mem.v;
}
export async function bumpVersion(env) {
  const r = await env.DB.prepare('update data_version set v = v + 1, at = ?1 where id = 1 returning v, at')
    .bind(Math.floor(Date.now() / 1000))
    .first();
  mem = { v: r ? r.v : 0, t: Date.now(), at: r ? r.at : 0 };
}
export async function cacheMiddleware(c, next) {
  if (c.req.method !== 'GET' || c.req.path === '/api/sync') return next();
  const u = new URL(c.req.url);
  const v = await dataVersion(c.env);
  // Replicas can lag, so read the primary for 30 seconds after a change.
  const fresh = Math.floor(Date.now() / 1000) - mem.at < 30;
  if (c.env.DB.withSession)
    c.env = { ...c.env, DB: c.env.DB.withSession(fresh ? 'first-primary' : 'first-unconstrained') };
  const key = new Request(`${u.origin}/__c/${v}${u.pathname}${u.search}`);
  const cache = caches.default;
  const dbg = c.req.header('x-debug-cache') === '1';
  const hit = await cache.match(key);
  if (hit) {
    const h = new Headers(hit.headers);
    h.set('cache-control', h.get('x-orig-cc') ?? 'no-cache, private');
    h.delete('x-orig-cc');
    if (dbg) h.set('x-cache', 'HIT v' + v);
    return new Response(hit.body, { status: hit.status, headers: h });
  }
  await next();
  const res = c.res;
  if (res.status === 200) {
    const h = new Headers(res.headers);
    h.set('x-orig-cc', res.headers.get('cache-control') ?? '');
    h.set('cache-control', 'public, max-age=3600');
    c.executionCtx.waitUntil(cache.put(key, new Response(res.clone().body, { status: 200, headers: h })));
  }
  if (dbg) {
    const m = (await c.env.DB.prepare('select 1').run()).meta;
    const h = new Headers(res.headers);
    h.set('x-cache', 'MISS v' + v + (m ? ' primary=' + m.served_by_primary + ' region=' + m.served_by_region : ''));
    c.res = new Response(res.body, { status: res.status, headers: h });
  }
}
