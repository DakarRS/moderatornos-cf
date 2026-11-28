import { CalendarDays } from 'lucide-react'
import { describeDate } from '#/lib/people'
import type { Person } from '#/lib/people'
import { describeTenure } from '#/lib/tenure'
import { cn } from '#/lib/utils'

type Props = { person: Person; className?: string }

export function PersonDates({ person, className }: Props) {
  if (!person.joined_on && !person.left_on) return null
  const tenure = describeTenure(person)

  return (
    <p className={cn('flex items-center gap-1.5 text-muted-foreground', className)}>
      <CalendarDays className="size-3.5 shrink-0" aria-hidden />
      <span className="flex flex-wrap gap-x-3">
        {person.joined_on && (
          <span suppressHydrationWarning>
            Joined {describeDate(person.joined_on, person.joined_precision)}
            {tenure && ` (${tenure})`}
          </span>
        )}
        {person.left_on && <span>Left {describeDate(person.left_on, person.left_precision)}</span>}
      </span>
    </p>
  )
}
