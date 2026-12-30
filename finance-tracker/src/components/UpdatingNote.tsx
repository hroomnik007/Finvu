import { useEffect, useSyncExternalStore } from 'react'
import { useIsFetching } from '@tanstack/react-query'
import { useTranslation } from '../i18n'
import { endUpdating, isUpdating, subscribeUpdating } from '../lib/fastStart'

/** "Aktualizujem…" by the logo while the data stored from last time is refreshed. */
export function UpdatingNote() {
  const { t } = useTranslation()
  const updating = useSyncExternalStore(subscribeUpdating, isUpdating)
  const fetching = useIsFetching() > 0
  useEffect(() => {
    // A short wait: between two rounds of requests nothing is fetching for a moment
    if (!updating || fetching) return
    const timer = setTimeout(endUpdating, 150)
    return () => clearTimeout(timer)
  }, [updating, fetching])
  if (!updating) return null
  return <span className="updating-note" role="status">{t.offline.updating}</span>
}
