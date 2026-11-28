import { useEffect } from 'react'

// Cursor light on cards and the hero panel. Mouse and pen only, and not with reduced motion.
const SELECTOR = '.lift-card, .hero'

export function PointerEffects() {
  useEffect(() => {
    const calm = matchMedia('(prefers-reduced-motion: reduce)')
    if (calm.matches) return

    let frame = 0
    let x = 0
    let y = 0
    let hit: Element | null = null
    let current: HTMLElement | null = null
    let box: DOMRect | null = null

    const reset = (el: HTMLElement | null) => {
      if (el) ['--mx', '--my'].forEach((name) => el.style.removeProperty(name))
    }

    const paint = () => {
      frame = 0
      const target = hit?.closest<HTMLElement>(SELECTOR) ?? null
      if (target !== current) {
        reset(current)
        current = target
        box = target ? target.getBoundingClientRect() : null
      }
      if (!current) return
      box ??= current.getBoundingClientRect()
      const px = x - box.left
      const py = y - box.top
      current.style.setProperty('--mx', `${px}px`)
      current.style.setProperty('--my', `${py}px`)
    }

    const move = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return
      x = event.clientX
      y = event.clientY
      hit = event.target as Element | null
      if (!frame) frame = requestAnimationFrame(paint)
    }
    const stale = () => {
      box = null
    }
    const leave = () => {
      reset(current)
      current = null
      box = null
    }

    document.addEventListener('pointermove', move, { passive: true })
    document.addEventListener('pointerleave', leave)
    addEventListener('scroll', stale, { passive: true })
    addEventListener('resize', stale, { passive: true })
    return () => {
      document.removeEventListener('pointermove', move)
      document.removeEventListener('pointerleave', leave)
      removeEventListener('scroll', stale)
      removeEventListener('resize', stale)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [])

  return null
}
