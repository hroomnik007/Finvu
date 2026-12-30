import { lazy, useState, type ComponentType } from 'react'

export interface PreloadablePage<P> {
  (props: P): React.ReactElement
  /** Downloads the page's code ahead; safe to call again after a failure. */
  preload: () => Promise<unknown>
}

/**
 * A lazy page that skips Suspense once its code is here. React holds an empty
 * fallback on screen for about 0.3 s even when the code arrives sooner, which
 * showed as a blank page on the first visit.
 */
export function preloadable<P extends object>(load: () => Promise<ComponentType<P>>): PreloadablePage<P> {
  let ready: ComponentType<P> | null = null
  let loading: Promise<{ default: ComponentType<P> }> | null = null
  const preload = () => {
    loading ??= load().then(c => { ready = c; return { default: c } }, err => { loading = null; throw err })
    return loading
  }
  const Lazy = lazy(preload) as unknown as ComponentType<P>
  function Page(props: P) {
    // Fixed for the life of the page: switching later would remount it
    const [Shown] = useState<ComponentType<P>>(() => ready ?? Lazy)
    return <Shown {...props} />
  }
  return Object.assign(Page, { preload })
}

/** Runs the tasks one by one while the browser has nothing better to do. */
export function whenIdle(tasks: (() => Promise<unknown>)[]): () => void {
  let stopped = false
  const idle = (fn: () => void) => typeof window.requestIdleCallback === 'function'
    ? void window.requestIdleCallback(fn, { timeout: 2000 })
    : void setTimeout(fn, 200)
  const next = (i: number) => {
    if (stopped || i >= tasks.length) return
    idle(() => {
      if (stopped) return
      tasks[i]().catch(() => { /* loads again when the page opens */ }).finally(() => next(i + 1))
    })
  }
  next(0)
  return () => { stopped = true }
}
