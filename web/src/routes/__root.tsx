import { HeadContent, Link, Outlet, Scripts, createRootRoute } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { getOrigin } from '#/lib/origin'
import { SITE_DESCRIPTION, canonicalLink, seo } from '#/lib/seo'
import { PointerEffects } from '#/components/PointerEffects'
import { ThemeToggle } from '#/components/ThemeToggle'
import { SITE_NAME } from '#/lib/site'
import font400 from '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url'
import font700 from '@fontsource-variable/source-serif-4/files/source-serif-4-latin-wght-normal.woff2?url'
import appCss from '../styles.css?url'

export const Route = createRootRoute({
  beforeLoad: async () => ({ origin: (await getOrigin()) as string }),
  head: ({ match, matches }) => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      ...seo({ description: SITE_DESCRIPTION, origin: match.context.origin }),
    ],
    scripts: [
      {
        // Dark is the default. Runs before paint so a saved choice never flashes the other theme.
        children:
          "try{var t=localStorage.getItem('theme');document.documentElement.classList.toggle('dark',t?t==='dark':true)}catch(e){}",
      },
      // Cloudflare Web Analytics (free, no cookies), only when a token is configured.
      ...(process.env.CF_BEACON_TOKEN
        ? [
            {
              src: 'https://static.cloudflareinsights.com/beacon.min.js',
              defer: true,
              'data-cf-beacon': `{"token": "${process.env.CF_BEACON_TOKEN}"}`,
            },
          ]
        : []),
    ],
    links: [
      { rel: 'preload', as: 'font', type: 'font/woff2', href: font400, crossOrigin: 'anonymous' },
      { rel: 'preload', as: 'font', type: 'font/woff2', href: font700, crossOrigin: 'anonymous' },
      { rel: 'stylesheet', href: appCss },
      { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' },
      canonicalLink(match.context.origin, matches[matches.length - 1].pathname),
    ],
  }),
  component: () => <Outlet />,
  shellComponent: RootDocument,
})

function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body className="flex min-h-dvh flex-col">
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        <header className="sticky top-0 z-10 border-b bg-background/95">
          <div className="mx-auto flex h-14 max-w-[110rem] items-center gap-2 px-fluid">
            <Link to="/" className="flex min-w-0 shrink items-center gap-2 font-bold">
              <span
                aria-hidden
                className="font-display grid size-8 shrink-0 place-items-center rounded-md bg-primary text-lg font-semibold leading-none text-primary-foreground"
              >
                M
              </span>
              <span className="truncate max-[399px]:sr-only">{SITE_NAME}</span>
            </Link>
            <nav aria-label="Main" className="ml-auto flex shrink-0 items-center gap-0.5 text-sm sm:gap-1">
              {[
                { to: '/', label: 'People' },
                { to: '/solutions', label: 'Solutions' },
              ].map(({ to, label }) => (
                <Link
                  key={to}
                  to={to}
                  activeOptions={{ exact: to === '/' }}
                  className="rounded-full px-3 py-1.5 text-muted-foreground sm:px-4 transition-colors hover:text-foreground data-[status=active]:bg-secondary data-[status=active]:text-secondary-foreground data-[status=active]:shadow-sm"
                >
                  {label}
                </Link>
              ))}
            </nav>
            <ThemeToggle />
          </div>
        </header>
        <main id="main" className="mx-auto w-full max-w-[110rem] flex-1 px-fluid py-fluid">
          {children}
        </main>
        <footer className="site-footer mt-8">
          <div className="mx-auto flex max-w-[110rem] flex-wrap items-center justify-between gap-3 px-fluid py-6 text-sm text-muted-foreground">
            <span className="font-bold text-foreground">{SITE_NAME}</span>
            <nav aria-label="Footer" className="flex gap-4">
              <Link to="/" className="hover:text-foreground">
                People
              </Link>
              <Link to="/solutions" className="hover:text-foreground">
                Solutions
              </Link>
            </nav>
          </div>
        </footer>
        <PointerEffects />
        <Scripts />
      </body>
    </html>
  )
}
