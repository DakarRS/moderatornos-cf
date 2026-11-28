import { Link, createFileRoute, notFound, useCanGoBack, useRouter } from '@tanstack/react-router'
import { ArrowLeft } from 'lucide-react'
import { CategoryBadges } from '#/components/CategoryBadges'
import { CountryLabel } from '#/components/CountryLabel'
import { PersonAvatar } from '#/components/PersonAvatar'
import { PersonDates } from '#/components/PersonDates'
import { WebsiteLink } from '#/components/WebsiteLink'
import { Button } from '#/components/ui/button'
import { Card, CardContent } from '#/components/ui/card'
import { getPerson } from '#/lib/people'
import type { Person } from '#/lib/people'
import { SITE_DESCRIPTION, seo, summarize } from '#/lib/seo'

function describe(person: Person) {
  if (person.bio?.trim()) return summarize(person.bio)
  const facts = [...person.categories.map((category) => category.name), person.country?.name].filter(Boolean)
  return facts.length ? facts.join(' · ') : SITE_DESCRIPTION
}

export const Route = createFileRoute('/people/$id')({
  loader: async ({ params }) => {
    const person = await getPerson({ data: params.id })
    if (!person) throw notFound()
    return person
  },
  head: ({ loaderData: person, match }) => ({
    meta: person
      ? [
          ...seo({
            title: person.display_name,
            description: describe(person),
            image: person.avatar_url,
            origin: match.context.origin,
          }),
          // The router renders this as a JSON-LD script, but its meta type does not list the key.
          {
            'script:ld+json': {
              '@context': 'https://schema.org',
              '@type': 'Person',
              name: person.display_name,
              url: `${match.context.origin}/people/${person.id}`,
              description: describe(person),
              ...(person.avatar_url ? { image: person.avatar_url } : {}),
            },
          } as unknown as { name: string },
        ]
      : [],
    links: person?.avatar_url
      ? [
          {
            rel: 'preload',
            as: 'image',
            href: /_a$/.test(person.avatar_url) ? `${person.avatar_url}?still=1` : person.avatar_url,
            fetchPriority: 'high',
          },
          { rel: 'preconnect', href: new URL(person.avatar_url).origin },
        ]
      : [],
  }),
  component: PersonPage,
})

function PersonPage() {
  const person = Route.useLoaderData()
  const router = useRouter()
  const canGoBack = useCanGoBack()

  return (
    <article className="mx-auto w-full max-w-[84rem]">
      <Button variant="ghost" size="sm" className="-ml-2" asChild>
        {/* A person can be in several tabs, so going back is the only way to land on the right one. */}
        <Link
          to="/"
          onClick={(event) => {
            if (canGoBack) {
              event.preventDefault()
              router.history.back()
            }
          }}
        >
          <ArrowLeft aria-hidden /> Back to directory
        </Link>
      </Button>

      <Card className="mt-4 pt-0 before:hidden">
        <div className="banner" aria-hidden />
        <CardContent>
          <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
            <PersonAvatar
              person={person}
              className="mt-2 size-28 shrink-0 text-4xl ring-1 ring-border sm:size-36 sm:text-5xl"
            />
            <div className="min-w-0 sm:pt-2">
              <h1 className="text-fluid-h2 font-semibold">{person.display_name}</h1>
              {person.country && <CountryLabel country={person.country} className="mt-2" />}
              <PersonDates person={person} className="mt-2 text-sm" />
              <div className="mt-3">
                <CategoryBadges person={person} />
              </div>
            </div>
          </div>

          {person.bio && <p className="mt-6 leading-relaxed whitespace-pre-line">{person.bio}</p>}

          <WebsiteLink website={person.website} className="mt-6 text-sm" />
        </CardContent>
      </Card>
    </article>
  )
}
