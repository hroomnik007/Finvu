import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { useShell } from '../context/ShellContext'
import { monthIndex } from '../utils/monthRange'
import { andNext, slideIn } from '../utils/slideIn'
import { followSwipe } from '../utils/monthSwipe'

/**
 * Phones: the page's coloured card dragged sideways changes the month (the
 * arrows in the header do the same). The card and what is under it slide in.
 */
export function MonthSwipe({ children }: { children: ReactNode }) {
  const shell = useShell()
  const ref = useRef<HTMLDivElement>(null)
  const shellRef = useRef(shell)
  useLayoutEffect(() => { shellRef.current = shell })

  const at = shell ? monthIndex(shell.month, shell.year) : 0
  const shownAt = useRef(at)
  useLayoutEffect(() => {
    const dir = Math.sign(at - shownAt.current) as -1 | 0 | 1
    shownAt.current = at
    if (dir) slideIn(andNext(ref.current, true), dir, 40)
  }, [at])

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    return followSwipe(el, {
      canGo: step => step > 0 || !!shellRef.current?.canPrev,
      onAim: step => shellRef.current?.onAim(step),
      onStep: step => shellRef.current?.onStep(step),
    })
  }, [])

  if (!shell) return <>{children}</>
  return (
    <div ref={ref} className="month-swipe">
      {children}
      <div className="month-dots" aria-hidden>
        <i style={shell.canPrev ? undefined : { opacity: 0 }} /><i className="is-on" /><i />
      </div>
    </div>
  )
}
