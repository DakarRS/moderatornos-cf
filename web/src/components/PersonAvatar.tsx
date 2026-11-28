import { useEffect, useRef, useState } from 'react'
import type { Person } from '#/lib/people'
import { Avatar, AvatarFallback, AvatarImage } from '#/components/ui/avatar'
import { cn } from '#/lib/utils'

const TINTS = ['#2f6b4f', '#7a5c2e', '#8a3b2e', '#3f5f73', '#5f6b2c', '#6b4a5a', '#44505a', '#8a6a1f']

// Array.from keeps multi-unit characters whole.
function initials(name: string) {
  // Skip leading punctuation.
  const words = (name.replace(/^[^\p{L}\p{N}]+/u, '') || name).trim().split(/\s+/)
  const letters =
    words.length > 1 ? words.slice(0, 2).map((word) => Array.from(word)[0]) : Array.from(words[0]).slice(0, 2)
  return letters.join('').toUpperCase()
}

// Animated avatars (keys ending in _a) show a still frame until hover; a tap plays them briefly on touch.
const isAnimated = (url: string | null) => !!url && /\/api\/avatars\/[a-f0-9]{24}-[a-z0-9]+_a$/.test(url)

function AnimatedAvatarImage({ url, className }: { url: string; className?: string }) {
  const [playing, setPlaying] = useState(false)
  const anchor = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    // Listen on the surrounding card or row, not only the picture.
    const scope = anchor.current?.closest('a, article, section, header') ?? anchor.current
    if (!scope) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const start = (ms?: number) => {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
      clearTimeout(timer)
      const img = new Image()
      img.onload = () => {
        setPlaying(true)
        if (ms) timer = setTimeout(() => setPlaying(false), ms)
      }
      img.src = url
    }
    const stop = () => {
      clearTimeout(timer)
      setPlaying(false)
    }
    const enter = (e: Event) => (e as PointerEvent).pointerType === 'mouse' && start()
    const leave = (e: Event) => (e as PointerEvent).pointerType === 'mouse' && stop()
    const down = (e: Event) => (e as PointerEvent).pointerType !== 'mouse' && start(4000)
    const focus = (e: Event) => (e.target as HTMLElement).matches?.(':focus-visible') && start()
    scope.addEventListener('pointerenter', enter)
    scope.addEventListener('pointerleave', leave)
    scope.addEventListener('pointerdown', down)
    scope.addEventListener('focusin', focus)
    scope.addEventListener('focusout', stop)
    return () => {
      clearTimeout(timer)
      scope.removeEventListener('pointerenter', enter)
      scope.removeEventListener('pointerleave', leave)
      scope.removeEventListener('pointerdown', down)
      scope.removeEventListener('focusin', focus)
      scope.removeEventListener('focusout', stop)
    }
  }, [url])
  return (
    <span ref={anchor} className="contents">
      <AvatarImage src={playing ? url : `${url}?still=1`} alt="" className={className} />
    </span>
  )
}

export function PersonAvatar({ person, className }: { person: Person; className?: string }) {
  return (
    <Avatar className={cn('size-14 text-lg', className)}>
      {person.avatar_url && isAnimated(person.avatar_url) && (
        <AnimatedAvatarImage url={person.avatar_url} className="object-cover" />
      )}
      {person.avatar_url && !isAnimated(person.avatar_url) && (
        <AvatarImage src={person.avatar_url} alt="" className="object-cover" />
      )}
      <AvatarFallback className="font-bold text-white" style={{ backgroundColor: TINTS[person.id % TINTS.length] }}>
        {initials(person.display_name)}
      </AvatarFallback>
    </Avatar>
  )
}
