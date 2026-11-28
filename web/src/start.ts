import { createMiddleware, createStart } from '@tanstack/react-start'

// Scripts must be inline for server rendering to hydrate, so script-src allows 'unsafe-inline'.
// Everything else is locked to this site. Avatars are served by this site (/storage).
// Picture hosts besides this site, e.g. the API's address when it serves /storage itself.
// IMAGE_ORIGINS="https://api.example.com https://cdn.example.com" (space separated, https only).
const imageOrigins = (process.env.IMAGE_ORIGINS ?? '')
  .split(/\s+/)
  .filter((origin) => /^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(origin))

const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com",
  "style-src 'self' 'unsafe-inline'",
  ["img-src 'self' data:", ...imageOrigins].join(' '),
  "font-src 'self' data:",
  "connect-src 'self' https://cloudflareinsights.com",
  'frame-src https://www.youtube-nocookie.com',
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ')

const securityHeaders = createMiddleware({ type: 'request' }).server(async ({ next }) => {
  const result = await next()
  const headers = result.response.headers
  headers.set('Content-Security-Policy', CSP)
  headers.set('X-Frame-Options', 'DENY')
  headers.set('X-Content-Type-Options', 'nosniff')
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()')
  headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
  return result
})

export const startInstance = createStart(() => ({ requestMiddleware: [securityHeaders] }))
