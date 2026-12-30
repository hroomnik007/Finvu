import { useState, useEffect, useLayoutEffect, useRef, useCallback } from 'react'
import { X, Check, Pencil, ChevronRight, ArrowLeft, BadgeCheck, LogOut, Camera, Flag, Flame, Target, BarChart3, Trophy, Zap, Users, Hourglass, Globe, ShieldCheck, Database, type LucideIcon } from 'lucide-react'
import { useTranslation } from '../i18n'
import { showErrorToast } from '../lib/toastStore'
import { pluralForm } from '../utils/plural'
import { formatDateLocale } from '../utils/format'
import { apiErrorMessage } from '../utils/apiError'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { useModalA11y } from '../hooks/useModalA11y'
import { updateAvatar, updateUserSettings } from '../api/auth'
import { getTransactions } from '../api/transactions'
import { getAchievements, type AchievementState } from '../api/achievements'
import { visibleAchievements, type AchievementI18nKey } from '../data/achievements'
import { useSettingsContext } from '../context/SettingsContext'
import { usePersonColors } from '../hooks/usePersonColors'
import { isPhotoUrl, avatarSrc, MONOGRAM_PREFIX, MONOGRAM_GRADIENTS, monogramGradientFor } from '../utils/avatar'
import { useAuth } from '../context/AuthContext'
import { useHousehold } from '../hooks/useHousehold'

// Black and white like Nastavenia (owner: no decorative colours, so no emoji either)
const ACHIEVEMENT_ICONS: Record<AchievementI18nKey, LucideIcon> = {
  firstTransaction: Flag, weekStreak: Flame, firstSavingsGoal: Target, firstReport: BarChart3,
  budgetMet: Trophy, speedster: Zap, teamPlayer: Users, veteran: Hourglass,
}

function RowIcon({ icon: Icon }: { icon: LucideIcon }) {
  return <span className="profile-icon" aria-hidden><Icon size={18} strokeWidth={1.8} /></span>
}

const COUNTRY_OPTIONS = [
  { code: 'SK', flag: '🇸🇰' },
  { code: 'CZ', flag: '🇨🇿' },
  { code: 'HU', flag: '🇭🇺' },
  { code: 'PL', flag: '🇵🇱' },
  { code: 'GB', flag: '🇬🇧' },
]

/** Centre and size of the avatar the profile was opened from (top bar) */
export interface ProfileOrigin { x: number; y: number; size: number }

const REVEAL_MS = 360
const REVEAL_EASE = 'cubic-bezier(.3,.7,.2,1)'
// PR (2026-12-09, desktop since 2026-12-10): the profile grows out of the tapped
// avatar as a circle and closes back into it; reduced motion skips it
const revealWanted = (origin?: ProfileOrigin | null): origin is ProfileOrigin =>
  !!origin && typeof window !== 'undefined' && typeof window.matchMedia === 'function'
  && !window.matchMedia('(prefers-reduced-motion: reduce)').matches

export function ProfileModal({ onClose: close, onLogout, origin }: { onClose: () => void; onLogout?: () => void; origin?: ProfileOrigin | null }) {
  const panelEl = useRef<HTMLDivElement | null>(null)
  const backdropEl = useRef<HTMLDivElement>(null)
  const avatarEl = useRef<HTMLDivElement>(null)
  const closing = useRef(false)
  // The circle in the panel's own coordinates (on desktop the panel is a window
  // in the middle, the avatar sits in the top bar outside it)
  const reveal = (o: ProfileOrigin) => {
    const r = panelEl.current!.getBoundingClientRect()
    const x = o.x - r.left, y = o.y - r.top
    const at = (rad: number) => `circle(${rad}px at ${x}px ${y}px)`
    return { small: at(o.size / 2), big: at(Math.hypot(Math.max(x, r.width - x), Math.max(y, r.height - y))) }
  }
  // The photo flies from the top bar to the middle as a copy above the panel: inside
  // the circle-clipped panel a part of it was cut off on the way (owner 2026-12-10)
  const flyAvatar = (o: ProfileOrigin, opening: boolean, opts: KeyframeAnimationOptions) => {
    const el = avatarEl.current
    const r = el?.getBoundingClientRect()
    if (!el || !r || !r.width) return null
    const away = `translate(${o.x - (r.left + r.width / 2)}px, ${o.y - (r.top + r.height / 2)}px) scale(${o.size / r.width})`
    const copy = el.cloneNode(true) as HTMLElement
    Object.assign(copy.style, { position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, margin: '0', zIndex: '60', pointerEvents: 'none', opacity: '1' })
    copy.setAttribute('aria-hidden', 'true')
    document.body.appendChild(copy)
    // The pencil next to the photo waits until the photo has landed
    const badge = el.nextElementSibling as HTMLElement | null
    el.style.visibility = 'hidden'
    if (badge) badge.style.visibility = 'hidden'
    const anim = copy.animate(opening ? [{ transform: away }, { transform: 'none' }] : [{ transform: 'none' }, { transform: away }], { ...opts, fill: 'forwards' })
    if (opening) anim.onfinish = () => { copy.remove(); el.style.visibility = ''; if (badge) badge.style.visibility = '' }
    return copy
  }
  // Desktop dims the page behind the window: fade that in and out with the circle
  const dimFrames = [{ backgroundColor: 'rgba(4,3,8,0)', backdropFilter: 'blur(0px)' }, { backgroundColor: 'rgba(4,3,8,0.6)', backdropFilter: 'blur(6px)' }]
  const dims = () => window.matchMedia('(min-width: 1024px)').matches
  useLayoutEffect(() => {
    if (!revealWanted(origin) || !panelEl.current?.animate) return
    const opts = { duration: REVEAL_MS, easing: REVEAL_EASE }
    const c = reveal(origin)
    panelEl.current.animate([{ clipPath: c.small }, { clipPath: c.big }], opts)
    if (dims()) backdropEl.current?.animate(dimFrames, opts)
    flyAvatar(origin, true, opts)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once, on open
  }, [])
  const onClose = useCallback(() => {
    if (closing.current) return
    if (!revealWanted(origin) || !panelEl.current?.animate) { close(); return }
    closing.current = true
    const opts = { duration: REVEAL_MS * 0.85, easing: REVEAL_EASE, fill: 'forwards' as const }
    const c = reveal(origin)
    const anim = panelEl.current.animate([{ clipPath: c.big }, { clipPath: c.small }], opts)
    if (dims()) backdropEl.current?.animate([...dimFrames].reverse(), opts)
    const copy = flyAvatar(origin, false, opts)
    anim.onfinish = () => { copy?.remove(); close() }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- helpers only read refs
  }, [close, origin])

  const { colorOf, known } = usePersonColors()
  const { profileName: ctxName, profileAvatar: ctxAvatar, setProfile } = useSettingsContext()
  const { user, refreshUser } = useAuth()
  const { household } = useHousehold()
  const { t, locale } = useTranslation()
  const regionName = (code: string) => {
    try { return new Intl.DisplayNames([locale], { type: 'region' }).of(code) ?? code } catch { return code }
  }

  const [profileNameDraft, setProfileNameDraft] = useState(user?.name || ctxName)
  // One pencil opens the name, the photo and the monogram colours
  const [editing, setEditing] = useState(false)
  const [profileAvatarDraft, setProfileAvatarDraft] = useState(() => {
    if (user?.avatarUrl && !isPhotoUrl(user.avatarUrl)) return user.avatarUrl
    return ctxAvatar
  })
  const [photoUrl, setPhotoUrl] = useState<string | null>(() =>
    isPhotoUrl(user?.avatarUrl) ? user!.avatarUrl! : null
  )
  const [photoUploading, setPhotoUploading] = useState(false)
  const [txnCount, setTxnCount] = useState<number | null>(null)
  const [logoutConfirm, setLogoutConfirm] = useState(false)
  const [country, setCountry] = useState(user?.country ?? 'SK')
  const [achState, setAchState] = useState<Map<string, AchievementState>>(new Map())
  const [pickedAch, setPickedAch] = useState<string | null>(null)

  useEffect(() => {
    getTransactions({ limit: 1 }).then(({ total }) => setTxnCount(total)).catch(() => {})
    getAchievements().then(({ data }) => setAchState(new Map(data.map(a => [a.key, a])))).catch(() => {})
  }, [])

  const { dialogProps: profileModalDialogProps, panelRef: profileModalPanelRef } = useModalA11y({ open: true, onClose })

  // Saved as soon as it is confirmed (Enter, ✓ or leaving the field)
  async function saveName() {
    const next = profileNameDraft.trim()
    if (!next || next === (user?.name ?? '')) { setProfileNameDraft(user?.name || ctxName); return }
    try {
      await updateUserSettings({ name: next })
      setProfile(next, profileAvatarDraft)
      await refreshUser()
    } catch (err) {
      setProfileNameDraft(user?.name || ctxName)
      showErrorToast(apiErrorMessage(err, t.common.saveFailed, t))
    }
  }

  function handlePhotoUpload() {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/*'
    input.onchange = async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0]
      if (!file) return
      if (file.size > 10 * 1024 * 1024) {
        showErrorToast(t.profile.photoTooBig)
        return
      }
      setPhotoUploading(true)
      const reader = new FileReader()
      reader.onload = async (ev) => {
        const base64 = ev.target?.result as string
        try {
          await updateAvatar(base64)
          setPhotoUrl(base64)
          setProfileAvatarDraft('')
          await refreshUser()
        } catch {
          showErrorToast(t.profile.photoUploadFailed)
        } finally {
          setPhotoUploading(false)
        }
      }
      reader.readAsDataURL(file)
    }
    input.click()
  }

  const [now] = useState(() => Date.now())
  const trackingDays = user?.tracking_start_date
    ? Math.floor((now - new Date(user.tracking_start_date).getTime()) / 86400000)
    : null
  const since = user?.tracking_start_date ?? user?.createdAt ?? null
  const unlockedKeys = new Set([...achState.values()].filter(s => s.unlocked).map(s => s.key))
  const achievements = visibleAchievements(unlockedKeys).map(a => ({
    ...a,
    name: t.achievements.items[a.i18nKey].name,
    desc: t.achievements.items[a.i18nKey].desc,
    hint: t.achievements.items[a.i18nKey].hint,
    unlocked: achState.get(a.key)?.unlocked ?? false,
    unlockedAt: achState.get(a.key)?.unlockedAt ?? null,
  }))
  // Unlocked first, in their usual order
  const achievementsShown = [...achievements].sort((a, b) => Number(b.unlocked) - Number(a.unlocked))
  const unlockedCount = achievements.filter(a => a.unlocked).length
  const shownAch = achievementsShown.find(a => a.key === pickedAch) ?? achievementsShown[0]
  const achievementsOf = t.profile.achievementsOf.replace('{unlocked}', String(unlockedCount)).replace('{total}', String(achievements.length))

  const initial = (user?.name || ctxName)?.[0]?.toUpperCase() ?? '?'
  const avatarMonogram = !photoUrl
    ? monogramGradientFor(user?.avatarUrl && !isPhotoUrl(user.avatarUrl) ? user.avatarUrl : profileAvatarDraft)
    : null

  // The same colour as in the lists and the share bars
  const own = user && known(user.id) ? colorOf(user.id) : { from: '#7C3AED', to: '#C026D3' }

  const stats = [
    { n: txnCount !== null ? String(txnCount) : '—', l: txnCount !== null ? pluralForm(txnCount, t.profile.transactionsForms, locale) : t.profile.transactionsForms.many },
    { n: trackingDays !== null ? String(trackingDays) : '—', l: trackingDays !== null ? pluralForm(trackingDays, t.profile.days, locale) : t.profile.days.many },
    ...(since ? [{ n: formatDateLocale(since, locale, { day: 'numeric', month: 'numeric', year: 'numeric' }), l: t.profile.trackingSinceLabel }] : []),
  ]

  const openSettings = (section: 'security' | 'data') => {
    localStorage.setItem('settings_open_section', section)
    window.location.hash = 'settings'
    onClose()
  }

  return (
    <div
      ref={backdropEl}
      className="profile-backdrop fixed inset-0 z-50 flex items-center justify-center"
      style={{ background: 'var(--profile-dim, rgba(4,3,8,0.6))', backdropFilter: 'var(--profile-blur, blur(6px))', WebkitBackdropFilter: 'var(--profile-blur, blur(6px))' }}
      onClick={onClose}
    >
      <div
        ref={el => { profileModalPanelRef.current = el; panelEl.current = el }} {...profileModalDialogProps}
        className="profile-panel"
        style={{ outline: 'none', background: 'var(--aurora-bg-image)', display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden' }}
        onClick={e => e.stopPropagation()}
      >
        {/* Phone: back like any full screen; desktop: ✕ like any window */}
        <div className="profile-head">
          <button type="button" className="round-btn lg:!hidden" aria-label={t.profile.back} title={t.profile.back} onClick={onClose}><ArrowLeft size={18} aria-hidden /></button>
          <h2>{t.nav.profile}</h2>
          <button type="button" className="round-btn max-lg:!hidden" aria-label={t.common.close} title={t.common.close} onClick={onClose}><X size={18} aria-hidden /></button>
        </div>

        <div className="profile-body">
          <div className="profile-col">
            {/* ── Who and since when ── */}
            <section className="profile-card" style={{ padding: 18 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <div ref={avatarEl} style={{ width: 68, height: 68, flexShrink: 0, borderRadius: '50%', overflow: 'hidden', background: photoUrl ? 'transparent' : avatarMonogram ? `linear-gradient(135deg,${avatarMonogram[0]},${avatarMonogram[1]})` : `linear-gradient(135deg,${own.from},${own.to})`, display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: photoUploading ? 0.6 : 1 }}>
                  {photoUrl ? (
                    <img src={avatarSrc(photoUrl)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} alt="" />
                  ) : !avatarMonogram && user?.avatarUrl && !isPhotoUrl(user.avatarUrl) ? (
                    <span style={{ fontSize: 32, lineHeight: 1 }}>{user.avatarUrl}</span>
                  ) : (
                    <span style={{ color: 'white', fontWeight: 700, fontSize: 26, fontFamily: "'Outfit', sans-serif" }}>{initial}</span>
                  )}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="profile-name">{user?.name || ctxName || t.profile.defaultUser}</div>
                  <div className="quiet-line" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{user?.email}</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontFamily: "'Manrope', sans-serif", fontSize: 13, fontWeight: 700, color: 'var(--aurora-emerald)' }}><BadgeCheck size={15} aria-hidden />{t.profile.verified}</div>
                </div>
                <button type="button" className={editing ? 'round-btn is-on' : 'round-btn is-soft'} style={{ alignSelf: 'flex-start' }} aria-label={editing ? t.common.save : t.profile.edit} title={editing ? t.common.save : t.profile.edit} aria-expanded={editing}
                  onClick={() => setEditing(v => !v)}>
                  {editing ? <Check size={18} aria-hidden /> : <Pencil size={16} aria-hidden />}
                </button>
              </div>

              {editing && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 16 }}>
                  <label className="profile-field">
                    <span>{t.settings.name}</span>
                    <input
                      type="text"
                      value={profileNameDraft}
                      data-keep-font
                      autoComplete="name"
                      maxLength={100}
                      onChange={e => setProfileNameDraft(e.target.value)}
                      onBlur={() => void saveName()}
                      onKeyDown={e => { if (e.key === 'Enter') { e.currentTarget.blur(); setEditing(false) } }}
                    />
                  </label>
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
                    <button type="button" className="soft-pill" style={{ display: 'inline-flex', alignItems: 'center', gap: 7, padding: '0 16px' }} onClick={handlePhotoUpload} disabled={photoUploading}>
                      <Camera size={16} aria-hidden /> {t.profile.uploadPhoto}
                    </button>
                    <div role="group" aria-label={t.profile.monogramColor} style={{ display: 'flex', flexWrap: 'wrap', gap: 9 }}>
                      {MONOGRAM_GRADIENTS.map(([key, [c1, c2]]) => {
                        const v = MONOGRAM_PREFIX + key
                        const active = !photoUrl && (profileAvatarDraft ? profileAvatarDraft === v : user?.avatarUrl === v)
                        return (
                          <button key={key} type="button" aria-pressed={active} aria-label={`${t.profile.monogramColor} ${key}`}
                            onClick={async () => {
                              setProfileAvatarDraft(v)
                              setPhotoUrl(null)
                              try { await updateAvatar(v); await refreshUser() } catch { /* non-critical */ }
                            }}
                            style={{ width: 32, height: 32, borderRadius: '50%', cursor: 'pointer', background: `linear-gradient(135deg,${c1},${c2})`, border: 'none', boxShadow: active ? '0 0 0 2px var(--aurora-card), 0 0 0 4px var(--aurora-hi)' : 'none', color: '#fff', fontFamily: "'Outfit', sans-serif", fontWeight: 700, fontSize: 13 }}>
                            {initial}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                </div>
              )}

              <div className="profile-stats" style={{ gridTemplateColumns: `repeat(${stats.length}, auto)` }}>
                {stats.map((st, i) => <div key={i}><b>{st.n}</b><span>{st.l}</span></div>)}
              </div>
            </section>

            {/* ── Links; country is picked right here ── */}
            <section className="profile-card">
              <label className="profile-row">
                <RowIcon icon={Globe} />
                <span>{t.profile.country}</span>
                <small>{regionName(country)}</small>
                <ChevronRight size={16} aria-hidden />
                <select
                  value={country}
                  aria-label={t.profile.country}
                  onChange={async e => {
                    const val = e.target.value
                    const before = country
                    setCountry(val)
                    try { await updateUserSettings({ country: val }); await refreshUser() }
                    catch (err) { setCountry(before); showErrorToast(apiErrorMessage(err, t.common.saveFailed, t)) }
                  }}
                  style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer', width: '100%' }}
                >
                  {COUNTRY_OPTIONS.map(c => (
                    <option key={c.code} value={c.code}>{c.flag} {regionName(c.code)}</option>
                  ))}
                </select>
              </label>
              {user?.household_enabled && household && (
                <button type="button" className="profile-row" onClick={() => { window.location.hash = 'household'; onClose() }}>
                  <RowIcon icon={Users} />
                  <span>{t.household.title}</span>
                  <small>{household.name}</small>
                  <ChevronRight size={16} aria-hidden />
                </button>
              )}
              <button type="button" className="profile-row" onClick={() => openSettings('security')}>
                <RowIcon icon={ShieldCheck} />
                <span>{t.profile.security}</span>
                <small>{user?.has_pin ? t.profile.pinOn : t.profile.pinOff}</small>
                <ChevronRight size={16} aria-hidden />
              </button>
              <button type="button" className="profile-row" onClick={() => openSettings('data')}>
                <RowIcon icon={Database} />
                <span>{t.profile.dataBackup}</span>
                <ChevronRight size={16} aria-hidden />
              </button>
            </section>
          </div>

          <div className="profile-col">
            {/* ── Achievements: all in sight, a tap explains one ── */}
            {achievements.length > 0 && (
              <section className="profile-card" style={{ padding: 18 }}>
                <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
                  <h3 className="card-title">{t.profile.tabAchievements}</h3>
                  <span className="quiet-line" style={{ fontWeight: 700 }}>{achievementsOf}</span>
                </div>
                <div aria-hidden style={{ height: 8, borderRadius: 99, margin: '12px 0 8px', background: 'var(--aurora-track)', overflow: 'hidden' }}>
                  <div style={{ width: `${(unlockedCount / achievements.length) * 100}%`, height: '100%', borderRadius: 99, background: 'var(--aurora-fill)' }} />
                </div>
                <div className="profile-badges">
                  {achievementsShown.map(a => {
                    const Icon = ACHIEVEMENT_ICONS[a.i18nKey]
                    return (
                      <button key={a.key} type="button" className={a.unlocked ? 'is-unlocked' : undefined} aria-pressed={shownAch.key === a.key} onClick={() => setPickedAch(a.key)}>
                        <i aria-hidden><Icon size={22} strokeWidth={1.8} /></i>
                        <span>{a.name}</span>
                      </button>
                    )
                  })}
                </div>
                <div className="cat-detail" role="status" style={{ margin: '10px 0 0', gap: 2 }}>
                  <b>{shownAch.name}</b>
                  <span className="quiet-line">{shownAch.unlocked ? shownAch.desc : shownAch.hint}</span>
                  {shownAch.unlockedAt && <span className="quiet-line">{t.achievements.unlockedOn.replace('{date}', formatDateLocale(shownAch.unlockedAt, locale, { day: 'numeric', month: 'long', year: 'numeric' }))}</span>}
                </div>
              </section>
            )}

            {onLogout && (
              <button type="button" className="profile-card profile-logout" onClick={() => setLogoutConfirm(true)}>
                <LogOut size={17} strokeWidth={2} aria-hidden /> {t.auth.logout}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ── Logout confirm ── */}
      <ConfirmDialog
        open={logoutConfirm}
        neutral
        message={t.profile.logoutTitle}
        confirmLabel={t.auth.logout}
        onConfirm={() => { setLogoutConfirm(false); onLogout?.() }}
        onCancel={() => setLogoutConfirm(false)}
      />
    </div>
  )
}
