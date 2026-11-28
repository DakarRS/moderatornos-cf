import { createServerFn } from '@tanstack/react-start'
import { getRequestHeader } from '@tanstack/react-start/server'

// The public address of the site, for canonical links and the sitemap.
// SITE_URL wins; otherwise use the request's forwarded headers.
export function originFrom(get: (name: string) => string | undefined): string {
  const fixed = process.env.SITE_URL?.trim().replace(/\/+$/, '')
  if (fixed) return fixed
  const host = get('x-forwarded-host') ?? get('host') ?? 'localhost'
  const proto = get('x-forwarded-proto') ?? (/^(localhost|127\.)/.test(host) ? 'http' : 'https')
  return `${proto.split(',')[0]}://${host.split(',')[0]}`
}

export const getOrigin = createServerFn({ method: 'GET' }).handler(async () =>
  originFrom((name) => getRequestHeader(name)),
)
