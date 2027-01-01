import { useState, useEffect, useLayoutEffect, useRef } from 'react'
import { fadeAway } from '../utils/slideIn'
import { createPortal } from 'react-dom'
import { CheckCircle2, AlertTriangle, Calendar, ClipboardCheck, TrendingUp, Target, Trophy, Users, type LucideIcon } from 'lucide-react'
import type { Page } from '../App'
import { getNotificationFeed, dismissNotification as dismissNotifApi, type NotificationFeedItem } from '../api/notifications'
import { useFormatters } from '../hooks/useFormatters'
import { useAuth } from '../context/AuthContext'
import { useTranslation } from '../i18n'
import type { Translations } from '../i18n/sk'
import { subscribeAchievementUnlocks } from '../utils/achievementEvents'
import { subscribeNotificationsRefresh } from '../utils/notificationEvents'
import { getAchievementMeta } from '../data/achievements'
import { notificationView, type NotificationView } from '../utils/notificationView'

interface Notification {
  id: string
  icon: LucideIcon
  title: string
  /** Short text on the detail line, after the amount when there is one. */
  desc: string
  time: string
  read: boolean
  color: string
  amount?: string
  target?: Page
}

const NOTIF_READ_KEY = 'finvu_read_notifications'
const ACHIEVEMENT_NOTIF_PREFIX = 'achievement-'

function saveReadIdsLocal(ids: string[]) {
  try { localStorage.setItem(NOTIF_READ_KEY, JSON.stringify(ids)) } catch { /* ignore */ }
}

function achievementNotification(key: string, t: Translations): Notification {
  const meta = getAchievementMeta(key)
  const name = meta ? t.achievements.items[meta.i18nKey].name : key
  return {
    id: `${ACHIEVEMENT_NOTIF_PREFIX}${key}`,
    icon: Trophy,
    title: t.achievements.notificationTitle.replace('{name}', name),
    desc: '',
    time: t.notifications.today,
    read: false,
    color: meta?.color ?? '#FBBF24',
  }
}

// On phones the header is drawn anew with every page: the count must not blink
let lastShown: { userId: string; list: Notification[] } | null = null

interface NotificationCenterProps {
  onNavigate?: (page: Page) => void
}

export function NotificationCenter({ onNavigate }: NotificationCenterProps) {
  const { t, locale } = useTranslation()
  const [open, setOpen] = useState(false)
  const { isAuthenticated, user } = useAuth()
  const userId = user?.id
  const [notifications, setNotifications] = useState<Notification[]>(() => userId && lastShown?.userId === userId ? lastShown.list : [])
  useEffect(() => { if (userId) lastShown = { userId, list: notifications } }, [userId, notifications])
  const [loading, setLoading] = useState(false)
  const running = useRef(false)
  const ref = useRef<HTMLDivElement>(null)
  const btnRef = useRef<HTMLButtonElement>(null)
  const dropdownRef = useRef<HTMLDivElement>(null)
  // Positioned via getBoundingClientRect + portal (same pattern as
  // LanguageSwitcher) instead of position:absolute relative to the trigger —
  // the trigger's wrapper is only bell-button-wide, so right:0 anchored the
  // panel off that narrow box instead of the viewport, cutting it off on the
  // left on mobile. left is clamped so the panel never overflows the viewport.
  const [dropPos, setDropPos] = useState<{ top: number; left: number; width: number } | null>(null)
  const { formatAmount } = useFormatters()
  const unreadCount = notifications.filter(n => !n.read).length

  useLayoutEffect(() => {
    const panel = dropdownRef.current
    if (open && panel) return () => fadeAway(panel)
  }, [open])

  function openDropdown() {
    if (btnRef.current) {
      const r = btnRef.current.getBoundingClientRect()
      const width = Math.min(400, window.innerWidth - 24)
      const left = Math.max(12, Math.min(r.right - width, window.innerWidth - width - 12))
      setDropPos({ top: r.bottom + 8, left, width })
    }
    setOpen(true)
  }

  useEffect(() => {
    if (!isAuthenticated) return
    return subscribeAchievementUnlocks(keys => {
      setNotifications(prev => {
        const existingIds = new Set(prev.map(n => n.id))
        const newOnes = keys
          .map(key => achievementNotification(key, t))
          .filter(n => !existingIds.has(n.id))
        return [...newOnes, ...prev]
      })
    })
  }, [isAuthenticated, t])

  useEffect(() => {
    if (!open) return
    function handleClick(e: MouseEvent) {
      const target = e.target as Node
      // The dropdown is portaled to <body>, so it isn't a DOM descendant of
      // ref — check both the trigger wrapper and the portaled dropdown.
      if (ref.current?.contains(target)) return
      if (dropdownRef.current?.contains(target)) return
      setOpen(false)
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [open])

  const KIND_ICON: Record<NotificationView['kind'], LucideIcon> = { budget: AlertTriangle, fixedDue: Calendar, income: TrendingUp, savings: Target, monthClose: ClipboardCheck, savingsInvite: Users }
  function feedItemToNotification(item: NotificationFeedItem): Notification {
    const v = notificationView(item, t, formatAmount, locale)
    return { id: item.id, icon: KIND_ICON[v.kind], title: v.title, desc: v.desc, time: v.time, read: v.read, color: v.color, amount: v.amount, target: v.target }
  }

  async function generateNotifications(silent = false) {
    if (running.current) return
    running.current = true
    if (!silent) setLoading(true)
    try {
      // One server-computed feed call replaces the former five client fetches;
      // the server also filters out dismissed items. Local date goes along so
      // "due today" respects the user's timezone.
      const now = new Date()
      const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
      const feed = await getNotificationFeed(todayStr)
      saveReadIdsLocal(feed.dismissed)
      const dismissedIds = new Set(feed.dismissed)

      const ns = feed.data.map(feedItemToNotification)

      // Preserve locally-added achievement-unlock entries across this
      // periodic regeneration — they aren't part of the deterministic
      // fetch-based list, so a plain overwrite would wipe them.
      setNotifications(prev => {
        const achievementOnes = prev.filter(n => n.id.startsWith(ACHIEVEMENT_NOTIF_PREFIX) && !dismissedIds.has(n.id))
        return [...achievementOnes, ...ns]
      })
    } catch { /* silently ignore fetch errors */ }
    if (!silent) setLoading(false)
    running.current = false
  }

  useEffect(() => {
    if (!isAuthenticated) return
    // Defer the initial run out of the effect body (avoids a synchronous
    // setState cascade during mount).
    const initial = setTimeout(() => generateNotifications(), 0)
    // Periodic + focus/visibility refresh so "due today" surfaces even in
    // long-lived sessions (e.g. app left open across midnight).
    const REFRESH_MS = 5 * 60 * 1000
    const interval = setInterval(() => generateNotifications(true), REFRESH_MS)
    const onFocus = () => generateNotifications(true)
    const onVisible = () => { if (document.visibilityState === 'visible') generateNotifications(true) }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisible)
    // A newly created transaction can generate a budget/fixedDue/income
    // notification — refresh immediately instead of waiting for the poll.
    const unsubscribe = subscribeNotificationsRefresh(() => generateNotifications(true))
    return () => {
      clearTimeout(initial)
      clearInterval(interval)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVisible)
      unsubscribe()
    }
  }, [isAuthenticated]) // eslint-disable-line react-hooks/exhaustive-deps

  function markAllRead() {
    setNotifications(ns => {
      const toMark = ns.filter(n => !n.read)
      const updated = ns.map(n => ({ ...n, read: true }))
      toMark.forEach(n => dismissNotifApi(n.id).catch(() => {}))
      saveReadIdsLocal(updated.map(n => n.id))
      return updated
    })
  }

  async function clearAll() {
    await Promise.all(notifications.map(n => dismissNotifApi(n.id).catch(() => {})))
    saveReadIdsLocal([])
    setNotifications([])
  }

  function handleItemClick(n: Notification) {
    setNotifications(ns => {
      const updated = ns.map(x => x.id === n.id ? { ...x, read: true } : x)
      if (!n.read) {
        dismissNotifApi(n.id).catch(() => {})
        saveReadIdsLocal(updated.filter(x => x.read).map(x => x.id))
      }
      return updated
    })
    if (n.target && onNavigate) {
      onNavigate(n.target)
      setOpen(false)
    }
  }

  return (
    <div ref={ref} style={{ position: 'relative', flexShrink: 0 }}>
      {/* Bell button */}
      <button
        ref={btnRef}
        type="button"
        className="top-icon"
        onClick={() => (open ? setOpen(false) : openDropdown())}
        aria-label={unreadCount > 0 ? t.notifications.unreadAria.replace('{n}', String(unreadCount)) : t.notifications.ariaLabel}
        aria-expanded={open}
        aria-haspopup="dialog"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9"/>
          <path d="M13.73 21a2 2 0 01-3.46 0"/>
        </svg>
        {unreadCount > 0 && (
          <span className="bell-count">{unreadCount}</span>
        )}
      </button>

      {/* Dropdown — portaled to <body> and positioned via getBoundingClientRect
          so it's anchored to the viewport (and clamped within it) rather than
          to the trigger's narrow wrapper box. */}
      {open && dropPos && createPortal(
        <div ref={dropdownRef} className="bell-panel pop-in" role="dialog" aria-label={t.notifications.title} style={{
          top: dropPos.top, left: dropPos.left, width: dropPos.width,
          // Fits between the trigger and the bottom nav; the list scrolls.
          maxHeight: `min(640px, calc(100svh - ${dropPos.top}px - var(--nav-clearance, 0px) - 12px))`,
        }}>
          <div className="bell-head">
            <h2 className="card-title">{t.notifications.title}</h2>
            {notifications.length > 0 && (unreadCount > 0
              ? <button type="button" onClick={markAllRead}>{t.notifications.markAll}</button>
              : <button type="button" onClick={clearAll}>{t.notifications.clear}</button>)}
          </div>

          {/* List */}
          {loading ? (
            <div style={{ padding: '32px 16px', textAlign: 'center' }}>
              <div style={{ width: 24, height: 24, borderRadius: '50%', border: '2px solid var(--aurora-gline)', borderTopColor: 'var(--aurora-violet)', animation: 'spin 0.8s linear infinite', margin: '0 auto 8px' }} />
              <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)' }}>{t.notifications.loading}</div>
            </div>
          ) : notifications.length === 0 ? (
            <div style={{ padding: '28px 16px', textAlign: 'center' }}>
              <div style={{
                width: 44, height: 44, borderRadius: 14, margin: '0 auto 10px',
                background: 'color-mix(in srgb, var(--aurora-emerald) 15%, var(--aurora-glass))',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                <CheckCircle2 size={22} color="var(--aurora-emerald)" strokeWidth={1.8} />
              </div>
              <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, fontWeight: 600, color: 'var(--aurora-hi)' }}>{t.notifications.emptyTitle}</div>
            </div>
          ) : (
            <div className="bell-list">
              {notifications.map(n => (
                <div
                  key={n.id}
                  className={n.read ? 'bell-item' : 'bell-item is-unread'}
                  onClick={() => handleItemClick(n)}
                  role={n.target ? 'button' : undefined}
                  tabIndex={n.target ? 0 : undefined}
                  onKeyDown={e => { if (n.target && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); handleItemClick(n) } }}
                >
                  <span className="bell-icon" style={{ background: `color-mix(in srgb, ${n.color} 15%, var(--aurora-glass))` }}>
                    <n.icon size={20} color={n.color} strokeWidth={1.8} aria-hidden />
                  </span>
                  <div className="bell-text">
                    <div className="bell-top">
                      <p className="bell-title">{n.title}</p>
                      <p className="bell-time">{n.time}</p>
                    </div>
                    {(n.amount || n.desc) && <p>{n.amount && <b>{n.amount}</b>}{n.amount && n.desc && ' · '}{n.desc}</p>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>,
        document.body
      )}
    </div>
  )
}
