import { useState, useEffect, useLayoutEffect, useRef, useCallback } from 'react'
import { X, Check, Pencil, ChevronRight, ChevronDown, ArrowLeft, LogOut, Camera, Lock } from 'lucide-react'
import { useTranslation } from '../i18n'
import { showErrorToast } from '../lib/toastStore'
import { pluralForm } from '../utils/plural'
import { formatDateLocale } from '../utils/format'
import { apiErrorMessage } from '../utils/apiError'
import { useModalA11y } from '../hooks/useModalA11y'
import { updateAvatar, updateUserSettings } from '../api/auth'
import { getTransactions } from '../api/transactions'
import { getAchievements, type AchievementState } from '../api/achievements'
import { visibleAchievements } from '../data/achievements'
import { AchievementDetailModal } from '../components/AchievementDetailModal'
import { useSettingsContext } from '../context/SettingsContext'
import { isPhotoUrl, avatarSrc, MONOGRAM_PREFIX, MONOGRAM_GRADIENTS, monogramGradientFor } from '../utils/avatar'
import { useAuth } from '../context/AuthContext'

const label: React.CSSProperties = { fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-faint)' }
const value: React.CSSProperties = { fontFamily: "'Manrope', sans-serif", fontSize: 14, fontWeight: 600, color: 'var(--aurora-hi)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
const group: React.CSSProperties = { background: 'var(--aurora-glass)', borderRadius: 16, overflow: 'hidden' }
const row: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', minHeight: 56 }
const divider = '1px solid var(--aurora-gline)'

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

  const { profileName: ctxName, profileAvatar: ctxAvatar, setProfile } = useSettingsContext()
  const { user, refreshUser } = useAuth()
  const { t, locale } = useTranslation()
  const regionName = (code: string) => {
    try { return new Intl.DisplayNames([locale], { type: 'region' }).of(code) ?? code } catch { return code }
  }

  const [nameEdit, setNameEdit] = useState(false)
  const [profileNameDraft, setProfileNameDraft] = useState(user?.name || ctxName)
  // O12: the photo upload and the monogram colours only after the pencil on the avatar
  const [avatarEdit, setAvatarEdit] = useState(false)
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
  const [selectedAch, setSelectedAch] = useState<number | null>(null)
  // Folded by default, so Odhlásiť fits on the screen without scrolling (owner 2026-12-10)
  const [achOpen, setAchOpen] = useState(false)

  useEffect(() => {
    getTransactions({ limit: 1 }).then(({ total }) => setTxnCount(total)).catch(() => {})
    getAchievements().then(({ data }) => setAchState(new Map(data.map(a => [a.key, a])))).catch(() => {})
  }, [])

  const { dialogProps: profileModalDialogProps, panelRef: profileModalPanelRef } = useModalA11y({ open: true, onClose })
  const { dialogProps: logoutModalDialogProps, panelRef: logoutModalPanelRef } = useModalA11y({ open: logoutConfirm, onClose: () => setLogoutConfirm(false), role: 'alertdialog' })

  // Saved as soon as it is confirmed (Enter, ✓ or leaving the field)
  async function saveName() {
    setNameEdit(false)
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
  const subline = [
    since ? t.profile.trackingSince.replace('{date}', formatDateLocale(since, locale, { day: 'numeric', month: 'long', year: 'numeric' })) : '',
    user?.household_enabled && user.household?.name ? `Rodina ${user.household.name}` : '',
  ].filter(Boolean).join(' · ')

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
  const achievementsOf = t.profile.achievementsOf.replace('{unlocked}', String(unlockedCount)).replace('{total}', String(achievements.length))

  const initial = (user?.name || ctxName)?.[0]?.toUpperCase() ?? '?'
  const avatarMonogram = !photoUrl
    ? monogramGradientFor(user?.avatarUrl && !isPhotoUrl(user.avatarUrl) ? user.avatarUrl : profileAvatarDraft)
    : null

  const stats = [
    { n: txnCount !== null ? String(txnCount) : '—', l: txnCount !== null ? pluralForm(txnCount, t.profile.transactionsForms, locale) : t.profile.transactionsForms.many },
    { n: trackingDays !== null ? String(trackingDays) : '—', l: trackingDays !== null ? pluralForm(trackingDays, t.profile.trackingDaysForms, locale) : t.profile.trackingDaysForms.many },
    { n: achievementsOf, l: t.profile.achievementsStat },
  ]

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
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 12px 0', flexShrink: 0 }}>
          <button type="button" className="lg:invisible hit-44" aria-label={t.profile.back} title={t.profile.back} onClick={onClose}
            style={{ width: 32, height: 32, display: 'grid', placeItems: 'center', borderRadius: '50%', border: '1px solid transparent', background: 'var(--aurora-glass)', color: 'var(--aurora-hi)', cursor: 'pointer' }}>
            {/* F2: the same round back button as Settings (the bare chevron was hard to see) */}
            <ArrowLeft size={16} />
          </button>
          <button type="button" className="hidden lg:grid hit-44" aria-label={t.common.close} title={t.common.close} onClick={onClose}
            style={{ width: 32, height: 32, placeItems: 'center', borderRadius: '50%', border: '1px solid transparent', background: 'var(--aurora-glass)', color: 'var(--aurora-hi)', cursor: 'pointer' }}>
            <X size={16} />
          </button>
        </div>

        <div style={{ overflowY: 'auto', flex: 1, padding: '0 16px calc(20px + env(safe-area-inset-bottom))' }}>
          {/* ── Header ── */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 4, marginBottom: 16 }}>
            <div style={{ position: 'relative', marginBottom: 8 }}>
              <div ref={avatarEl} style={{ width: 84, height: 84, borderRadius: '50%', overflow: 'hidden', background: photoUrl ? 'transparent' : avatarMonogram ? `linear-gradient(135deg,${avatarMonogram[0]},${avatarMonogram[1]})` : 'linear-gradient(135deg,var(--aurora-violet),var(--aurora-fuchsia))', display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: photoUploading ? 0.6 : 1 }}>
                {photoUrl ? (
                  <img src={avatarSrc(photoUrl)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} alt="" />
                ) : avatarMonogram ? (
                  <span style={{ color: 'white', fontWeight: 700, fontSize: 30, fontFamily: "'Outfit', sans-serif" }}>{initial}</span>
                ) : user?.avatarUrl && !isPhotoUrl(user.avatarUrl) ? (
                  <span style={{ fontSize: 36, lineHeight: 1 }}>{user.avatarUrl}</span>
                ) : profileAvatarDraft && !isPhotoUrl(profileAvatarDraft) ? (
                  <span style={{ fontSize: 36, lineHeight: 1 }}>{profileAvatarDraft}</span>
                ) : (
                  <span style={{ color: 'white', fontWeight: 700, fontSize: 30, fontFamily: "'Outfit', sans-serif" }}>{initial}</span>
                )}
              </div>
              <button type="button" className="hit-44" aria-label={t.profile.editAvatar} title={t.profile.editAvatar} aria-expanded={avatarEdit}
                onClick={() => setAvatarEdit(v => !v)}
                style={{ position: 'absolute', bottom: -2, right: -2, width: 28, height: 28, borderRadius: '50%', border: '2px solid var(--aurora-bg)', background: avatarEdit ? 'var(--aurora-emerald)' : 'var(--aurora-violet)', color: '#fff', display: 'grid', placeItems: 'center', cursor: 'pointer' }}>
                {avatarEdit ? <Check size={13} /> : <Pencil size={12} />}
              </button>
            </div>

            {avatarEdit && (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, margin: '6px 0 10px' }}>
                <button type="button" onClick={handlePhotoUpload} disabled={photoUploading}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, height: 32, padding: '0 14px', borderRadius: 99, border: 'none', background: 'var(--aurora-glass)', color: 'var(--aurora-hi)', fontFamily: "'Manrope', sans-serif", fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>
                  <Camera size={14} /> {t.profile.uploadPhoto}
                </button>
                <div role="group" aria-label={t.profile.monogramColor} style={{ display: 'flex', gap: 8 }}>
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
                        style={{ width: 30, height: 30, borderRadius: '50%', cursor: 'pointer', background: `linear-gradient(135deg,${c1},${c2})`, border: 'none', boxShadow: active ? '0 0 0 2px var(--aurora-bg), 0 0 0 4px var(--aurora-hi)' : 'none', color: '#fff', fontFamily: "'Outfit', sans-serif", fontWeight: 700, fontSize: 12 }}>
                        {initial}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            <h2 style={{ fontFamily: "'Outfit', sans-serif", fontSize: 22, fontWeight: 700, color: 'var(--aurora-hi)', margin: 0, maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {user?.name || ctxName || t.profile.defaultUser}
            </h2>
            <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-lo)', margin: 0, maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis' }}>{user?.email}</p>
            {subline && <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-faint)', margin: 0 }}>{subline}</p>}
          </div>

          {/* ── Stats that hold for everyone ── */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8, marginBottom: 12 }}>
            {stats.map((st, i) => (
              <div key={i} style={{ background: 'var(--aurora-glass)', borderRadius: 14, padding: '10px 6px', textAlign: 'center', minWidth: 0 }}>
                <div style={{ fontFamily: "'Outfit', sans-serif", fontSize: 17, fontWeight: 700, color: 'var(--aurora-hi)', whiteSpace: 'nowrap' }}>{st.n}</div>
                <div style={{ ...label, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{st.l}</div>
              </div>
            ))}
          </div>

          {/* ── Own data, edited in place ── */}
          <div style={{ ...group, marginBottom: 16 }}>
            <div style={row}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={label}>{t.settings.name}</div>
                {nameEdit ? (
                  <input
                    type="text"
                    value={profileNameDraft}
                    data-keep-font
                    aria-label={t.settings.name}
                    autoComplete="name"
                    autoFocus
                    maxLength={100}
                    onChange={e => setProfileNameDraft(e.target.value)}
                    onBlur={() => void saveName()}
                    onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
                    style={{ ...value, width: '100%', background: 'transparent', border: 'none', outline: 'none', padding: 0 }}
                  />
                ) : (
                  <div style={value}>{user?.name || ctxName || '—'}</div>
                )}
              </div>
              <button type="button" className="hit-44" aria-label={nameEdit ? t.common.save : t.profile.editName} title={nameEdit ? t.common.save : t.profile.editName}
                onMouseDown={e => { if (nameEdit) e.preventDefault() }}
                onClick={() => { if (nameEdit) void saveName(); else setNameEdit(true) }}
                style={{ width: 30, height: 30, display: 'grid', placeItems: 'center', borderRadius: 9, border: 'none', background: 'transparent', color: nameEdit ? 'var(--aurora-emerald)' : 'var(--aurora-faint)', cursor: 'pointer', flexShrink: 0 }}>
                {nameEdit ? <Check size={15} /> : <Pencil size={14} />}
              </button>
            </div>
            <div style={{ ...row, borderTop: divider }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={label}>{t.auth.email}</div>
                <div style={value}>{user?.email ?? '—'}</div>
              </div>
              <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, fontWeight: 700, padding: '3px 9px', borderRadius: 99, background: 'rgba(52,211,153,0.12)', color: 'var(--aurora-emerald)', flexShrink: 0 }}>{t.profile.verified}</span>
            </div>
            <label style={{ ...row, borderTop: divider, cursor: 'pointer', position: 'relative' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={label}>{t.profile.country}</div>
                <div style={value}>{COUNTRY_OPTIONS.find(c => c.code === country)?.flag} {regionName(country)}</div>
              </div>
              <ChevronRight size={16} style={{ color: 'var(--aurora-faint)', flexShrink: 0 }} />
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
          </div>

          {/* ── Achievements ── */}
          {achievements.length > 0 && (
            <div style={{ marginBottom: 16 }}>
              <button type="button" aria-expanded={achOpen} aria-controls="profile-achievements" onClick={() => setAchOpen(o => !o)}
                style={{ ...group, width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', border: 'none', cursor: 'pointer', textAlign: 'left', marginBottom: achOpen ? 10 : 0 }}>
                <span style={{ flex: 1, fontFamily: "'Outfit', sans-serif", fontSize: 14, fontWeight: 600, color: 'var(--aurora-hi)' }}>{t.profile.tabAchievements}</span>
                <span style={label}>{achievementsOf}</span>
                <ChevronDown size={16} color="var(--aurora-faint)" aria-hidden style={{ flexShrink: 0, transform: achOpen ? 'rotate(180deg)' : undefined, transition: 'transform 0.15s' }} />
              </button>
              {/* F1: all of them wrap into rows (a scrolling strip cut the fourth off and hid the rest) */}
              {achOpen && <div id="profile-achievements" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {achievementsShown.map(a => (
                  <button key={a.key} type="button" onClick={() => setSelectedAch(achievements.indexOf(a))}
                    style={{ flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: 6, height: 32, padding: '0 12px', borderRadius: 99, border: 'none', cursor: 'pointer', background: 'var(--aurora-glass)', color: 'var(--aurora-hi)', opacity: a.unlocked ? 1 : 0.45, fontFamily: "'Manrope', sans-serif", fontSize: 12.5, fontWeight: 600, whiteSpace: 'nowrap' }}>
                    {a.unlocked ? <span aria-hidden>{a.emoji}</span> : <Lock size={13} aria-hidden />}{a.name}
                  </button>
                ))}
              </div>}
            </div>
          )}

          {/* ── Links to Settings instead of copies ── */}
          <div style={{ ...group, marginBottom: 18 }}>
            {([
              ['security', t.profile.security, user?.has_pin ? t.profile.pinOnInSettings : t.profile.pinOffInSettings],
              ['data', t.profile.dataBackup, t.profile.inSettings],
            ] as const).map(([section, title, sub], i) => (
              <button key={section} type="button" onClick={() => { localStorage.setItem('settings_open_section', section); window.location.hash = 'settings'; onClose() }} className="profile-link"
                style={{ ...row, width: '100%', background: 'transparent', border: 'none', borderTop: i > 0 ? divider : 'none', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ ...value, fontSize: 14 }}>{title}</div>
                  <div style={label}>{sub}</div>
                </div>
                <ChevronRight size={16} style={{ color: 'var(--aurora-faint)', flexShrink: 0 }} />
              </button>
            ))}
          </div>

          {onLogout && (
            <button type="button" onClick={() => setLogoutConfirm(true)}
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, width: '100%', height: 44, border: 'none', background: 'transparent', color: 'var(--aurora-rose)', fontFamily: "'Manrope', sans-serif", fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>
              <LogOut size={15} strokeWidth={2} /> {t.auth.logout}
            </button>
          )}
        </div>
      </div>

      {selectedAch !== null && achievements[selectedAch] && (
        <AchievementDetailModal
          emoji={achievements[selectedAch].emoji}
          color={achievements[selectedAch].color}
          name={achievements[selectedAch].name}
          desc={achievements[selectedAch].desc}
          hint={achievements[selectedAch].hint}
          unlocked={achievements[selectedAch].unlocked}
          unlockedAt={achievements[selectedAch].unlockedAt}
          onClose={() => setSelectedAch(null)}
        />
      )}

      {/* ── Logout confirm ── */}
      {logoutConfirm && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/60"
          onClick={() => setLogoutConfirm(false)}
        >
          <div
            ref={logoutModalPanelRef} {...logoutModalDialogProps}
            style={{ outline: 'none', background: 'var(--aurora-panel)', border: '1px solid var(--aurora-gline)', borderRadius: 20, padding: 28, width: '100%', maxWidth: 340 }}
            onClick={e => e.stopPropagation()}
          >
            <div style={{ width: 52, height: 52, borderRadius: 16, background: 'color-mix(in srgb, var(--aurora-violet) 12%, transparent)', border: '1px solid color-mix(in srgb, var(--aurora-violet) 20%, transparent)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 12px' }}>
              <LogOut size={22} color="var(--aurora-violet)" />
            </div>
            <h3 style={{ fontFamily: "'Outfit', sans-serif", fontSize: 17, fontWeight: 700, color: 'var(--aurora-hi)', textAlign: 'center', margin: '0 0 8px' }}>
              {t.profile.logoutTitle}
            </h3>
            <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 14, color: 'var(--aurora-faint)', textAlign: 'center', margin: '0 0 24px', lineHeight: 1.5 }}>
              {t.profile.logoutRedirect}
            </p>
            <div style={{ display: 'flex', gap: 12 }}>
              <button
                onClick={() => setLogoutConfirm(false)}
                style={{ flex: 1, height: 48, borderRadius: 14, background: 'var(--aurora-glass)', border: '1px solid transparent', color: 'var(--aurora-lo)', fontSize: 14, fontWeight: 500, cursor: 'pointer', fontFamily: "'Manrope', sans-serif" }}
              >
                {t.common.cancel}
              </button>
              <button
                onClick={() => { setLogoutConfirm(false); onLogout?.() }}
                style={{ flex: 1, height: 48, borderRadius: 14, background: 'linear-gradient(135deg, #ef4444, #dc2626)', border: 'none', color: 'white', fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: "'Outfit', sans-serif" }}
              >
                {t.auth.logout}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
