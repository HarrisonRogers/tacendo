import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { useBlocker, type ShouldBlockFn } from '@tanstack/react-router'

// Fades the page's content into the shared background before navigating to
// the home page. True while it fades, so the page can be made inert.
export function useExitFade(pageRef: RefObject<HTMLElement | null>) {
  const exitAnimationsRef = useRef<Animation[]>([])
  const exitingRef = useRef(false)
  const [exiting, setExiting] = useState(false)

  useEffect(() => () => {
    exitAnimationsRef.current.forEach(animation => animation.cancel())
  }, [])

  useBlocker({
    enableBeforeUnload: false,
    shouldBlockFn: useCallback<ShouldBlockFn>(async ({ current, next }) => {
      if (exitingRef.current) return true
      if (current.routeId === next.routeId || next.routeId !== '/') return false
      const page = pageRef.current
      if (!page || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false

      exitingRef.current = true
      setExiting(true)
      // Fade the content into the shared background before the route unmounts.
      exitAnimationsRef.current = Array.from(page.children).map(child => child.animate(
        [{ opacity: getComputedStyle(child).opacity }, { opacity: 0 }],
        { duration: 300, easing: 'ease-out', fill: 'forwards' },
      ))
      await Promise.allSettled(exitAnimationsRef.current.map(animation => animation.finished))
      return false
    }, [pageRef]),
  })

  return exiting
}
