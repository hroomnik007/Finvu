import { startTransition, useOptimistic } from 'react'

/**
 * A switch that answers the tap at once: the returned value changes in the next
 * frame, while the page behind it is drawn without blocking the screen (the old
 * one stays until the new one is ready).
 */
export function useInstant<T>(value: T, commit: (next: T) => void): [T, (next: T) => void] {
  const [shown, setShown] = useOptimistic(value)
  return [shown, next => startTransition(() => { setShown(next); commit(next) })]
}
