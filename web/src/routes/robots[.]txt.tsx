import { createFileRoute } from '@tanstack/react-router'
import { originFrom } from '#/lib/origin'
import { buildRobots } from '#/lib/sitemap'

export const Route = createFileRoute('/robots.txt')({
  server: {
    handlers: {
      GET: ({ request }) =>
        new Response(buildRobots(originFrom((name) => request.headers.get(name) ?? undefined)), {
          headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
        }),
    },
  },
})
