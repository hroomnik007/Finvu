import { useEffect, useRef } from 'react'
import { subscribePageAdd } from '../utils/addFormEvents'

/** Runs `onAdd` when the bottom nav's "+" is tapped on this page (see requestPageAdd). */
export function usePageAdd(onAdd: () => void): void {
  const ref = useRef(onAdd)
  useEffect(() => { ref.current = onAdd })
  useEffect(() => subscribePageAdd(() => ref.current()), [])
}
