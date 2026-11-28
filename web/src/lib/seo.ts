import { SITE_NAME } from '#/lib/site'

export const SITE_DESCRIPTION = 'The moderators at Aternos'

// The dark background: dark is the default theme, and Discord uses this for the embed's side bar.
const THEME_COLOR = '#110f0b'

const DEFAULT_IMAGE = '/og-image.png'

const MAX_DESCRIPTION = 200

// Embeds show a short line, so collapse newlines and cut on a word.
export function summarize(text: string) {
  const flat = text.replace(/\s+/g, ' ').trim()
  if (flat.length <= MAX_DESCRIPTION) return flat
  const cut = flat.slice(0, MAX_DESCRIPTION - 1)
  return `${cut.slice(0, cut.lastIndexOf(' ') > 0 ? cut.lastIndexOf(' ') : cut.length)}…`
}

// Embeds already show og:site_name, so only the tab title repeats it.
export function seo({
  title,
  description,
  image,
  origin = '',
}: {
  title?: string
  description: string
  image?: string | null
  // Link previews need an absolute image URL, so routes pass the site's address in.
  origin?: string
}) {
  title ??= SITE_NAME
  const hasOwnImage = Boolean(image)
  image ??= `${origin}${DEFAULT_IMAGE}`
  return [
    { title: title === SITE_NAME ? title : `${title} · ${SITE_NAME}` },
    { name: 'description', content: description },
    { name: 'theme-color', content: THEME_COLOR },
    { property: 'og:site_name', content: SITE_NAME },
    { property: 'og:type', content: 'website' },
    { property: 'og:title', content: title },
    { property: 'og:description', content: description },
    { property: 'og:image', content: image },
    ...(hasOwnImage
      ? []
      : [
          { property: 'og:image:width', content: '1200' },
          { property: 'og:image:height', content: '630' },
          { property: 'og:image:alt', content: `${SITE_NAME}. ${SITE_DESCRIPTION}` },
        ]),
    { property: 'og:locale', content: 'en' },
    { name: 'twitter:title', content: title },
    { name: 'twitter:description', content: description },
    { name: 'twitter:image', content: image },
    // A person's avatar is a small square, so "summary" shows it as a thumbnail. The default banner is wide.
    { name: 'twitter:card', content: hasOwnImage ? 'summary' : 'summary_large_image' },
  ]
}

export function canonicalLink(origin: string, pathname: string) {
  // The same page with a trailing slash or a query string is still one page.
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  return { rel: 'canonical', href: `${origin}${path}` }
}
