// Settings → Bezpečnosť → Zariadenia a relácie: the account's sign-in
// sessions and, with a PIN, the devices allowed to sign in with it.
import { Laptop, Monitor, Smartphone, Tablet, X } from 'lucide-react'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { GlassCard } from '../../components/GlassCard'
import { useModalA11y } from '../../hooks/useModalA11y'
import { useTranslation } from '../../i18n'
import { formatDateLocale } from '../../utils/format'
import { parseUserAgent } from '../../utils/parseUserAgent'
import type { DevicesAndSessions } from './useDevicesAndSessions'

export function DevicesModal({ open, onClose, hasPin, devices }: {
  open: boolean; onClose: () => void; hasPin: boolean; devices: DevicesAndSessions
}) {
  const { t, locale } = useTranslation()
  const { dialogProps, panelRef } = useModalA11y({ open, onClose })
  const {
    sessions, sessionsLoading, sessionDeletingId, handleDeleteSession,
    pinDevices, pinDevicesLoading, pinDeviceDeletingId, pinDeviceConfirmId, setPinDeviceConfirmId,
    handleRevokePinDevice, requestRevokePinDevice,
  } = devices

  return (
    <>
  {open && (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 fade-in" style={{ background: 'rgba(4,3,8,0.6)', backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)' }} onClick={() => onClose()}>
      <div ref={panelRef} {...dialogProps} style={{ outline: 'none', background: 'var(--aurora-bg-image)', border: '1px solid var(--aurora-gline)', borderRadius: 20, padding: 24, width: '100%', maxWidth: 420, maxHeight: '80vh', overflowY: 'auto' }} className="modal-in" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h2 style={{ fontFamily: "'Outfit', sans-serif", fontSize: 16, fontWeight: 700, color: 'var(--aurora-hi)', margin: 0 }}>{t.settings.devicesAndSessionsTitle}</h2>
          <button type="button" className="hit-44" aria-label={t.common.close} title={t.common.close} onClick={() => onClose()} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--aurora-faint)', padding: 4 }}><X size={16} /></button>
        </div>

        {/* Sekcia 1: Aktívne relácie (userSessions / refreshTokens) */}
        <h3 style={{ fontFamily: "'Outfit', sans-serif", fontSize: 14, fontWeight: 600, color: 'var(--aurora-faint)', margin: '0 0 10px' }}>{t.settings.activeSessions}</h3>
        {sessionsLoading ? (
          <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)' }}>{t.common.loading}</p>
        ) : sessions.length === 0 ? (
          <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)' }}>{t.settings.activeSessionsSubtitle}</p>
        ) : (
          <div className="flex flex-col gap-4">
            {sessions.map(session => {
              const isCurrent = session.id === (typeof window !== 'undefined' ? localStorage.getItem('finvu_session_id') : null)
              const DeviceIcon = /iPhone|iPad/i.test(session.deviceName ?? '') ? Smartphone
                : /Android Phone/i.test(session.deviceName ?? '') ? Smartphone
                : /Tablet/i.test(session.deviceName ?? '') ? Tablet
                : /Mac|Windows|Linux/i.test(session.deviceName ?? '') ? Laptop
                : Monitor
              return (
                <GlassCard key={session.id} radius={14} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{ width: 36, height: 36, borderRadius: 10, background: 'var(--aurora-glass)', border: '1px solid transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <DeviceIcon size={18} strokeWidth={1.5} color="var(--aurora-lo)" />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, fontWeight: 500, color: 'var(--aurora-hi)', margin: 0 }}>{session.deviceName ?? t.common.unknownDevice}</p>
                      {isCurrent && (
                        <span style={{ fontFamily: "'Outfit', sans-serif", fontSize: 12, fontWeight: 700, padding: '2px 6px', borderRadius: 99, background: 'rgba(52,211,153,0.15)', color: 'var(--aurora-emerald)', letterSpacing: '0.05em' }}>
                          {t.settings.currentSessionBadge}
                        </span>
                      )}
                    </div>
                    <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-faint)', margin: 0 }}>
                      {session.browser ?? ''}{session.location ? ` · ${session.location}` : ''}{session.ip ? ` · ${session.ip}` : ''}
                    </p>
                    <p style={{ fontFamily: "'Outfit', sans-serif", fontSize: 12, color: 'var(--aurora-faint)', margin: 0 }}>
                      {formatDateLocale(session.createdAt, locale, { day: 'numeric', month: 'short', year: 'numeric' })}
                    </p>
                  </div>
                  {!isCurrent && (
                    <button
                      onClick={() => handleDeleteSession(session.id)}
                      disabled={sessionDeletingId === session.id}
                      style={{ flexShrink: 0, background: 'rgba(251,113,133,0.1)', border: '1px solid rgba(251,113,133,0.25)', color: 'var(--aurora-rose)', borderRadius: 8, padding: '6px 12px', fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: "'Manrope', sans-serif" }}
                    >
                      {t.settings.logoutSession}
                    </button>
                  )}
                </GlassCard>
              )
            })}
          </div>
        )}

        {/* Sekcia 2: PIN rýchly prístup (pin_device_tokens) — nezávislý zoznam, nepárovaný s reláciami vyššie */}
        {hasPin && (
          <>
            <div style={{ borderTop: '1px solid var(--aurora-gline)', margin: '20px 0 16px' }} />
            <h3 style={{ fontFamily: "'Outfit', sans-serif", fontSize: 14, fontWeight: 600, color: 'var(--aurora-faint)', margin: '0 0 10px' }}>{t.settings.pinDevicesTitle}</h3>
            {pinDevicesLoading ? (
              <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)' }}>{t.common.loading}</p>
            ) : pinDevices.length === 0 ? (
              <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)' }}>{t.settings.pinDeviceNoDevices}</p>
            ) : (
              <div className="flex flex-col gap-4">
                {pinDevices.map(device => {
                  const { deviceName, browser } = parseUserAgent(device.label ?? '')
                  const DeviceIcon = /iPhone|iPad/i.test(deviceName) ? Smartphone
                    : /Android Phone/i.test(deviceName) ? Smartphone
                    : /Tablet/i.test(deviceName) ? Tablet
                    : /Mac|Windows|Linux/i.test(deviceName) ? Laptop
                    : Monitor
                  return (
                    <GlassCard key={device.id} radius={14} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <div style={{ width: 36, height: 36, borderRadius: 10, background: 'var(--aurora-glass)', border: '1px solid transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        <DeviceIcon size={18} strokeWidth={1.5} color="var(--aurora-lo)" />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, fontWeight: 500, color: 'var(--aurora-hi)', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{device.label ? deviceName : t.common.unknownDevice}</p>
                          {device.isCurrentDevice && (
                            <span style={{ fontFamily: "'Outfit', sans-serif", fontSize: 12, fontWeight: 700, padding: '2px 6px', borderRadius: 99, background: 'rgba(52,211,153,0.15)', color: 'var(--aurora-emerald)', letterSpacing: '0.05em', flexShrink: 0 }}>
                              {t.settings.pinDeviceCurrentBadge}
                            </span>
                          )}
                        </div>
                        <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-faint)', margin: 0 }}>
                          {device.label ? browser : ''}
                        </p>
                        <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-faint)', margin: 0 }}>
                          {t.settings.pinDeviceLastUsed}: {formatDateLocale(device.lastUsedAt, locale, { day: 'numeric', month: 'short', year: 'numeric' })}
                        </p>
                        <p style={{ fontFamily: "'Outfit', sans-serif", fontSize: 12, color: 'var(--aurora-faint)', margin: 0 }}>
                          {t.settings.pinDeviceExpires}: {formatDateLocale(device.expiresAt, locale, { day: 'numeric', month: 'short', year: 'numeric' })}
                        </p>
                      </div>
                      <button
                        onClick={() => requestRevokePinDevice(device)}
                        disabled={pinDeviceDeletingId === device.id}
                        style={{ flexShrink: 0, background: 'rgba(251,113,133,0.1)', border: '1px solid rgba(251,113,133,0.25)', color: 'var(--aurora-rose)', borderRadius: 8, padding: '6px 12px', fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: "'Manrope', sans-serif" }}
                      >
                        {t.settings.pinDeviceRevoke}
                      </button>
                    </GlassCard>
                  )
                })}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )}

  <ConfirmDialog
    open={!!pinDeviceConfirmId}
    message={t.settings.revokeCurrentDeviceWarning}
    onConfirm={() => (pinDeviceConfirmId ? handleRevokePinDevice(pinDeviceConfirmId) : undefined)}
    onCancel={() => setPinDeviceConfirmId(null)}
  />
    </>
  )
}
