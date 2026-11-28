import type { Person } from '#/lib/people'

type Dates = Pick<Person, 'joined_on' | 'left_on' | 'joined_precision' | 'left_precision'>

const plural = (count: number, unit: string) => `${count} ${unit}${count === 1 ? '' : 's'}`

export function describeTenure(person: Dates, today = new Date()) {
  if (!person.joined_on) return null
  const start = new Date(`${person.joined_on}T00:00:00Z`)
  const end = person.left_on ? new Date(`${person.left_on}T00:00:00Z`) : today
  const precisions = [person.joined_precision, person.left_on ? person.left_precision : null]
  // The admin saves exact dates as 'day', which the Person type leaves out.
  const exact = !precisions.some((precision) => precision === 'year' || precision === 'month')

  let months = (end.getUTCFullYear() - start.getUTCFullYear()) * 12 + end.getUTCMonth() - start.getUTCMonth()
  if (exact && end.getUTCDate() < start.getUTCDate()) months--
  if (months < 0) return null

  // A year-only date is stored as January 1st, so months would be made up.
  if (precisions.includes('year')) {
    const years = Math.floor(months / 12)
    return years ? `about ${plural(years, 'year')}` : 'less than a year'
  }
  if (months === 0) return 'less than a month'

  const years = Math.floor(months / 12)
  const rest = months % 12
  return [years && plural(years, 'year'), rest && plural(rest, 'month')].filter(Boolean).join(', ')
}
