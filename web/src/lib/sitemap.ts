import { json } from '#/lib/api'

type Page = { data: { updated_at: string; slug?: string; id?: number }[]; meta: { last_page: number } }

const MAX_PAGES = 20

const escapeXml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

async function all(path: string) {
  const rows: Page['data'] = []
  for (let page = 1; page <= MAX_PAGES; page++) {
    const result = await json<Page>(`${path}?per_page=100&page=${page}`)
    rows.push(...result.data)
    if (page >= result.meta.last_page) break
  }
  return rows
}

export async function buildSitemap(origin: string) {
  const [people, solutions] = await Promise.all([all('/people'), all('/solutions')])
  const urls: { path: string; updated?: string }[] = [
    { path: '/' },
    { path: '/solutions' },
    ...people.map((p) => ({ path: `/people/${p.id}`, updated: p.updated_at })),
    ...solutions.map((s) => ({ path: `/solutions/${s.slug}`, updated: s.updated_at })),
  ]
  const body = urls
    .map(({ path, updated }) => {
      const lastmod = updated ? `<lastmod>${escapeXml(updated.slice(0, 10))}</lastmod>` : ''
      return `<url><loc>${escapeXml(origin + path)}</loc>${lastmod}</url>`
    })
    .join('')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${body}</urlset>\n`
}

export function buildRobots(origin: string) {
  return `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\n\nSitemap: ${origin}/sitemap.xml\n`
}
