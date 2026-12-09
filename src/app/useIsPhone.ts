import { useEffect, useState } from 'react'

function matches(query: string): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(query).matches
}

function useMedia(text: string): boolean {
  const [on, setOn] = useState(() => matches(text))
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const query = window.matchMedia(text)
    const onChange = () => setOn(query.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [text])
  return on
}

/** Narrow screens (phones) start with the entry form instead of the budget. */
export function useIsPhone(): boolean {
  return useMedia('(max-width: 799px)')
}

/** Wide screens (a PC) keep the entry form at the right side (must match layout.css). */
export function useIsWide(): boolean {
  return useMedia('(min-width: 1200px)')
}
