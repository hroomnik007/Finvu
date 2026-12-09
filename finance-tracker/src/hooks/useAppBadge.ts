import { useEffect, useState } from 'react'
import { useFixedExpenses } from './useFixedExpenses'
import { APP_BADGE_PREF_EVENT, appBadgeEnabled, appBadgeSupported, dueTodayCount } from '../utils/appBadge'
import { todayISO } from '../utils/format'

/**
 * The number on the installed app's icon: fixed payments due today. Updated
 * whenever the app is open or comes back to the foreground; switched off in
 * Nastavenia → Notifikácie.
 */
export function useAppBadge(): void {
  const { fixedExpenses } = useFixedExpenses()
  const [enabled, setEnabled] = useState(appBadgeEnabled)
  // The day changes while the app sits in the background; re-read it on return
  const [day, setDay] = useState(todayISO)

  useEffect(() => {
    const onPref = () => setEnabled(appBadgeEnabled())
    const onVisible = () => { if (document.visibilityState === 'visible') setDay(todayISO()) }
    window.addEventListener(APP_BADGE_PREF_EVENT, onPref)
    window.addEventListener('storage', onPref)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener(APP_BADGE_PREF_EVENT, onPref)
      window.removeEventListener('storage', onPref)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  useEffect(() => {
    if (!appBadgeSupported()) return
    const [y, m, d] = day.split('-').map(Number)
    const count = enabled ? dueTodayCount(fixedExpenses, new Date(y, m - 1, d)) : 0
    const request = count > 0 ? navigator.setAppBadge(count) : navigator.clearAppBadge()
    request.catch(() => { /* not installed / not allowed: nothing to show */ })
  }, [fixedExpenses, enabled, day])
}
