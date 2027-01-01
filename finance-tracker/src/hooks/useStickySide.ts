import { useCallback } from 'react'

const GAP = 20

/**
 * Keeps a side column (position: sticky) in view while the page scrolls. One that
 * fits stays under the top edge; a taller one scrolls to its end first and then
 * stays there, so its last card can always be reached. Sets --side-top.
 */
export function useStickySide<T extends HTMLElement>() {
  return useCallback((el: T | null) => {
    if (!el || typeof ResizeObserver === 'undefined') return
    let scroller: HTMLElement | null = el.parentElement
    while (scroller && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement
    if (!scroller) return
    const root = scroller
    const update = () => el.style.setProperty('--side-top', `${Math.min(GAP, root.clientHeight - el.offsetHeight - GAP)}px`)
    const ro = new ResizeObserver(update)
    ro.observe(el)
    ro.observe(root)
    return () => ro.disconnect()
  }, [])
}
