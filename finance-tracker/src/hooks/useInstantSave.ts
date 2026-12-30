import { useCallback, useEffect, useRef } from 'react'
import { removeQueued, type InstantCreate } from '../lib/offlineQueue'
import { dismissToast } from '../lib/toastStore'
import { useSaveFeedback } from './useSaveFeedback'

/**
 * After a form that closed before the server answered: "Uložené · Späť" at
 * once. When the save fails, the row goes and the form opens again with what
 * was typed; if the person is elsewhere by then, the item waits among the
 * unsent ones with a retry (OfflineStatus).
 */
export function useInstantSave() {
  const feedback = useSaveFeedback()
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  return useCallback((added: InstantCreate, { remove, reopen, quiet }: {
    /** For "Späť"; left out for recurring items, where a delete takes the whole series. */
    remove?: (id: string) => Promise<void>
    /** Opens the form with the same values; false when another one is open. */
    reopen: () => boolean
    /** The form stays open and lists the item itself: a toast would only cover its keypad */
    quiet?: boolean
  }) => {
    let undone = false
    const toast = quiet ? null : feedback.saved(remove && (async () => {
      undone = true
      // Undo of something the server refused: nothing to delete there
      const id = await added.done.catch(() => null)
      if (id === null) removeQueued(added.id)
      else await remove(id)
    }))
    added.done.catch(err => {
      if (undone) return
      if (toast !== null) dismissToast(toast)
      if (mounted.current && reopen()) removeQueued(added.id)
      feedback.failed(err)
    })
  }, [feedback])
}
