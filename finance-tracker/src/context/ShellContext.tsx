import { createContext, useContext, type ReactNode } from 'react'
import type { Page } from '../App'

/** What the app shell hands to the pages: their header and the month in view. */
export interface Shell {
  page: Page
  month: number
  year: number
  /** Phones: the header, shown on top of the page so it scrolls away with it. */
  head: ReactNode
  /** Desktop: a place in the title row for the page's own controls (the year and export of Ročný). */
  headSlot?: HTMLElement | null
  /** The way this page came in: 1 from the right, -1 from the left, 0 no slide. */
  slide: -1 | 0 | 1
  canPrev: boolean
  onStep: (step: -1 | 1) => void
  /** Loads the month a swipe is heading to. */
  onAim: (step: -1 | 1) => void
}

const ShellContext = createContext<Shell | null>(null)
export const ShellProvider = ShellContext.Provider

/** Null outside the signed-in app (tests, a page rendered on its own). */
export function useShell(): Shell | null {
  return useContext(ShellContext)
}
