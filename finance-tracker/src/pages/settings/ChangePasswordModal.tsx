// Settings → Bezpečnosť → Zmeniť heslo. Mounted only while open, so every
// opening starts with empty fields.
import { useState } from 'react'
import { Check, X } from 'lucide-react'
import { changePassword } from '../../api/auth'
import { useModalA11y } from '../../hooks/useModalA11y'
import { useTranslation } from '../../i18n'
import { apiErrorMessage } from '../../utils/apiError'

export function ChangePasswordModal({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const [currentPw, setCurrentPw] = useState('')
  const [newPw, setNewPw] = useState('')
  const [confirmPw, setConfirmPw] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [ok, setOk] = useState(false)
  const { dialogProps, panelRef } = useModalA11y({ open: true, onClose: loading ? undefined : onClose })

  async function handleChangePassword() {
    setError(null)
    if (!currentPw || !newPw || !confirmPw) { setError(t.profile.fillAllFields); return }
    if (newPw.length < 8) { setError(t.profile.passwordMin8); return }
    if (newPw !== confirmPw) { setError(t.settings.passwordMismatch); return }
    setLoading(true)
    try {
      await changePassword(currentPw, newPw)
      setOk(true)
      setCurrentPw(''); setNewPw(''); setConfirmPw('')
      setTimeout(() => { setOk(false); onClose() }, 2000)
    } catch (err: unknown) {
      setError(apiErrorMessage(err, t.profile.changePwFailed, t))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 fade-in" onClick={() => onClose()}>
      <div ref={panelRef} {...dialogProps} style={{ outline: 'none', background: 'var(--aurora-panel)', border: '1px solid var(--aurora-gline)', borderRadius: 16, padding: 24, width: '100%', maxWidth: 360 }} className="modal-in" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h2 style={{ fontFamily: "'Outfit', sans-serif", fontSize: 16, fontWeight: 700, color: 'var(--aurora-hi)', margin: 0 }}>{t.settings.changePasswordAction}</h2>
          <button type="button" className="hit-44" aria-label={t.common.close} title={t.common.close} onClick={() => onClose()} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--aurora-faint)', padding: 4 }}><X size={16} /></button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {error && <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-rose)', margin: 0 }}>{error}</p>}
          {ok ? (
            <div style={{ height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 10, fontSize: 14, fontWeight: 600, color: 'var(--aurora-emerald)', background: 'rgba(52,211,153,0.1)', border: '1px solid rgba(52,211,153,0.2)' }}>
              <Check size={15} /> {t.settings.passwordChanged}
            </div>
          ) : (
            <>
              <input type="password" name="current-password" autoComplete="current-password" aria-label={t.settings.currentPassword} placeholder={t.settings.currentPassword} value={currentPw} onChange={e => setCurrentPw(e.target.value)} style={{ height: 44, width: '100%', background: 'var(--aurora-glass)', border: '1px solid transparent', borderRadius: 10, color: 'var(--aurora-hi)', fontSize: 14, padding: '0 14px', outline: 'none', fontFamily: "'Manrope', sans-serif", boxSizing: 'border-box' }} />
              <input type="password" name="new-password" autoComplete="new-password" aria-label={t.settings.newPasswordPlaceholder} placeholder={t.settings.newPasswordPlaceholder} value={newPw} onChange={e => setNewPw(e.target.value)} style={{ height: 44, width: '100%', background: 'var(--aurora-glass)', border: '1px solid transparent', borderRadius: 10, color: 'var(--aurora-hi)', fontSize: 14, padding: '0 14px', outline: 'none', fontFamily: "'Manrope', sans-serif", boxSizing: 'border-box' }} />
              <input type="password" name="confirm-new-password" autoComplete="new-password" aria-label={t.settings.confirmNewPassword} placeholder={t.settings.confirmNewPassword} value={confirmPw} onChange={e => setConfirmPw(e.target.value)} onKeyDown={e => e.key === 'Enter' && handleChangePassword()} style={{ height: 44, width: '100%', background: 'var(--aurora-glass)', border: '1px solid transparent', borderRadius: 10, color: 'var(--aurora-hi)', fontSize: 14, padding: '0 14px', outline: 'none', fontFamily: "'Manrope', sans-serif", boxSizing: 'border-box' }} />
              <button
                onClick={handleChangePassword}
                disabled={loading}
                style={{ height: 44, borderRadius: 10, fontSize: 14, fontWeight: 600, background: 'linear-gradient(135deg,var(--aurora-violet),var(--aurora-fuchsia))', color: 'white', border: 'none', cursor: loading ? 'not-allowed' : 'pointer', fontFamily: "'Outfit', sans-serif", opacity: loading ? 0.7 : 1, marginTop: 4 }}
              >
                {loading ? t.common.saving : t.settings.savePassword}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
