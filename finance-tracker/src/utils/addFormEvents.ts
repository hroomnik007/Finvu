// Lets any screen (first-run checklist, empty states) open one of the global
// add forms owned by GlobalFAB without prop drilling.
export type AddFormType = 'income' | 'variable' | 'fixed' | 'category'
const EVENT = 'finvu:open-add-form'

export function requestAddForm(type: AddFormType): void {
  window.dispatchEvent(new CustomEvent<AddFormType>(EVENT, { detail: type }))
}

export function subscribeAddForm(fn: (type: AddFormType) => void): () => void {
  const handler = (e: Event) => fn((e as CustomEvent<AddFormType>).detail)
  window.addEventListener(EVENT, handler)
  return () => window.removeEventListener(EVENT, handler)
}

// The "+" in the phone's bottom nav. Pages with their own add form (Príjmy,
// Variabilné, Fixné, Kategórie) open it, so its CSV-import button stays reachable;
// App sends the event only while such a page is shown.
const PAGE_ADD_EVENT = 'finvu:page-add'

export function requestPageAdd(): void {
  window.dispatchEvent(new Event(PAGE_ADD_EVENT))
}

export function subscribePageAdd(fn: () => void): () => void {
  window.addEventListener(PAGE_ADD_EVENT, fn)
  return () => window.removeEventListener(PAGE_ADD_EVENT, fn)
}

// "Usporiadať Prehľad" sits in the desktop top bar, the panel belongs to Prehľad.
// The bar is there first: a tap while Prehľad is still loading waits for it.
let arrangeFn: (() => void) | null = null
let arrangeWaiting = false

export function requestArrange(): void {
  if (arrangeFn) arrangeFn()
  else arrangeWaiting = true
}

export function subscribeArrange(fn: () => void): () => void {
  arrangeFn = fn
  if (arrangeWaiting) { arrangeWaiting = false; fn() }
  return () => { if (arrangeFn === fn) arrangeFn = null }
}
