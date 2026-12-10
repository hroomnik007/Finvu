import { useEffect, useRef } from 'react'
import type { FixedExpense } from '../types'
import { toLocalISO } from '../utils/format'
import { useTranslation } from '../i18n'
import { useFormatters } from './useFormatters'

const STORAGE_KEY = 'fixed_expense_notified'
const SETTINGS_KEY = 'fixed_expense_notifications_enabled'

function getNotifiedDates(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')
  } catch {
    return {}
  }
}

function setNotifiedDate(expenseId: string, date: string) {
  const notified = getNotifiedDates()
  notified[expenseId] = date
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(notified))
  } catch { /* ignore */ }
}

export function getNotificationsEnabled(): boolean {
  try {
    const val = localStorage.getItem(SETTINGS_KEY)
    return val === null ? true : val === 'true'
  } catch {
    return true
  }
}

export function setNotificationsEnabled(enabled: boolean) {
  try {
    localStorage.setItem(SETTINGS_KEY, String(enabled))
  } catch { /* ignore */ }
}

/**
 * Shows an OS notification. Goes through the service worker when there is an
 * active one: Chrome on Android refuses `new Notification()` ("Illegal
 * constructor"), so without this nothing ever appeared there, and Android only
 * puts the dot on the app icon for a notification it actually shows. Falls
 * back to the constructor where there is no worker (dev server).
 */
async function showSystemNotification(title: string, options: NotificationOptions): Promise<boolean> {
  try {
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined
    if (reg?.active) {
      await reg.showNotification(title, options)
      return true
    }
    new Notification(title, options)
    return true
  } catch {
    return false
  }
}

export function useFixedExpenseNotifications(fixedExpenses: FixedExpense[], isAuthenticated = false) {
  const { t } = useTranslation()
  const { formatAmount } = useFormatters()
  // Latest translations/formatter without re-running the notification effect on every render.
  const textRef = useRef({ t, formatAmount })
  useEffect(() => { textRef.current = { t, formatAmount } })

  useEffect(() => {
    if (!isAuthenticated) return
    if (!getNotificationsEnabled()) return
    if (!('Notification' in window)) return

    const today = new Date()
    const todayDay = today.getDate()
    const daysInThisMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate()
    const todayStr = toLocalISO(today)

    async function checkAndNotify() {
      let permission = Notification.permission
      if (permission === 'default') {
        permission = await Notification.requestPermission()
      }
      if (permission !== 'granted') return

      const notified = getNotifiedDates()

      for (const expense of fixedExpenses) {
        // The 29th–31st fall on the last day of a shorter month
        if (Math.min(expense.dayOfMonth, daysInThisMonth) !== todayDay) continue
        if (notified[expense.id!] === todayStr) continue

        const { t: tr, formatAmount: fmt } = textRef.current
        const shown = await showSystemNotification(tr.notifications.fixedDueTitle, {
          body: tr.notifications.fixedDueBody
            .replace('{label}', expense.label)
            .replace('{amount}', fmt(Number(expense.amount))),
          icon: '/pwa-192x192.png',
          // Same tag from two open tabs replaces instead of doubling
          tag: `fixed-due-${expense.id}-${todayStr}`,
          data: { url: '/#fixed-expenses' },
        })

        if (shown) setNotifiedDate(expense.id!, todayStr)
      }
    }

    checkAndNotify()
  }, [fixedExpenses, isAuthenticated])
}
