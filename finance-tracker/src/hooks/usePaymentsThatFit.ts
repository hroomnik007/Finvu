import { useCallback, useState } from 'react'

const MIN = 4
const GAP = 16

/**
 * Desktop Prehľad: how many upcoming payments bring their column level with the
 * others, never fewer than four. Returns a ref for the page grid (.ov) and the count.
 */
export function usePaymentsThatFit(total: number): [(el: HTMLElement | null) => (() => void) | undefined, number] {
  const [count, setCount] = useState(MIN)
  const ref = useCallback((root: HTMLElement | null) => {
    if (!root || typeof ResizeObserver === 'undefined') return
    const measure = () => {
      const column = root.querySelector('.pay-row')?.closest<HTMLElement>('.ov-col')
      // Hidden on the phone, or the card is turned off
      if (!column || root.offsetParent === null) return
      const height = (el: Element | null | undefined) => el?.getBoundingClientRect().height ?? 0
      // Own heights, before the columns are made level
      root.classList.add('is-measuring')
      const rows = [...column.querySelectorAll('.pay-row')].map(height)
      const own = height(column) - rows.slice(MIN).reduce((sum, h) => sum + h, 0)
      const left = root.querySelector('.ov-left')
      const inLeft = !!left?.contains(column)
      const beside = Math.max(0, ...[...root.querySelectorAll('.ov-pair > .ov-col')].filter(c => c !== column).map(height))
      const target = inLeft
        ? Math.max(beside, height(root.querySelector('.ov-main > .ov-col')) - [...(left?.querySelectorAll('.ov-left > .ov-item') ?? [])].reduce((sum, el) => sum + height(el) + GAP, 0))
        : height(left)
      root.classList.remove('is-measuring')
      const first = rows.slice(0, MIN)
      const row = first.reduce((sum, h) => sum + h, 0) / first.length
      const fit = MIN + Math.floor((target - own) / row)
      // Too few payments in the month: the card keeps its height instead of stretching its rows
      root.classList.toggle('is-short', fit > total)
      setCount(Math.max(MIN, Math.min(total, fit)))
    }
    const sizes = new ResizeObserver(measure)
    const watch = () => { sizes.disconnect(); sizes.observe(root); root.querySelectorAll('.ov-item').forEach(el => sizes.observe(el)) }
    watch()
    // Cards moved, hidden or loaded
    const cards = new MutationObserver(() => { watch(); measure() })
    cards.observe(root, { childList: true, subtree: true })
    return () => { sizes.disconnect(); cards.disconnect() }
  }, [total])
  return [ref, count]
}
