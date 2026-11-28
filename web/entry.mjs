import app from './dist/server/index.js'
export default {
  async fetch(request, env, ctx) {
    const p = new URL(request.url).pathname
    if (p === '/admin' || p.startsWith('/admin/') || p.startsWith('/admin-api/')) return env.ADMIN.fetch(request)
    return app.fetch(request, env, ctx)
  },
}
