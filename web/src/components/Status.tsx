import { Link, useRouter } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { Button } from '#/components/ui/button'
import { Card, CardContent } from '#/components/ui/card'
import { Skeleton } from '#/components/ui/skeleton'

export function Message({
  title,
  children,
  role,
  level = 'h1',
}: {
  title: string
  children: ReactNode
  role?: 'alert'
  level?: 'h1' | 'h2'
}) {
  const Heading = level
  return (
    <div role={role} className="lift-card mx-auto my-12 max-w-lg border bg-card px-8 py-14 text-center">
      <Heading className="gradient-text mx-auto text-fluid-h2 font-semibold">{title}</Heading>
      <div className="mt-2 text-muted-foreground">{children}</div>
    </div>
  )
}

export function ErrorState() {
  const router = useRouter()
  return (
    <Message title="The directory is unavailable" role="alert">
      <p>We couldn't load people just now.</p>
      <Button className="mt-6" onClick={() => router.invalidate()}>
        Try again
      </Button>
    </Message>
  )
}

export function NotFoundState() {
  return (
    <Message title="Nobody here">
      <p>That page or person doesn't exist.</p>
      <Button variant="outline" className="mt-6" asChild>
        <Link to="/">Back to the directory</Link>
      </Button>
    </Message>
  )
}

export function DirectorySkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,var(--card-min)),1fr))] gap-4"
    >
      <span className="sr-only">Loading</span>
      {Array.from({ length: 6 }, (_, index) => (
        <Card key={index} aria-hidden>
          <CardContent className="flex items-center gap-4">
            <Skeleton className="size-14 rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-4 w-1/2" />
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}
