import { useEffect, useState } from 'react'

// Returns the value after it has been stable for `delayMs`. Used to throttle
// search-input updates so we don't hit the DB on every keystroke.
export function useDebounce<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delayMs)
    return () => clearTimeout(t)
  }, [value, delayMs])
  return debounced
}
