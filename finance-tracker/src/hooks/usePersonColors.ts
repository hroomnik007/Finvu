import { createContext, useCallback, useContext } from 'react'
import { personColorById } from '../utils/personColor'
import type { PersonColor } from '../utils/personColor'

/** Colours of the household's members; empty outside a household. */
export const PersonColorsContext = createContext<ReadonlyMap<string, PersonColor>>(new Map())

/** The colour of one person, everywhere (utils/personColor). */
export function usePersonColors() {
  const colors = useContext(PersonColorsContext)
  const colorOf = useCallback((id: string): PersonColor => colors.get(id) ?? personColorById(id), [colors])
  /** False outside a household: the user's own avatar then keeps the app's accent. */
  const known = useCallback((id: string) => colors.has(id), [colors])
  return { colorOf, known }
}
