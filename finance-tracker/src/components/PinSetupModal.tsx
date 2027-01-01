import { useState, useEffect } from 'react'
import { useGoogleLogin } from '@react-oauth/google'
import { Delete, Check } from 'lucide-react'
import { useTranslation } from '../i18n'
import { DialogHeader } from './DialogHeader'
import { PIN_LENGTH } from '../utils/pin'
import { useModalA11y } from '../hooks/useModalA11y'

export interface PinIdentity { currentPassword?: string; currentPin?: string; googleAccessToken?: string }

interface PinSetupModalProps {
  open: boolean
  onClose: () => void
  onSetPin: (pin: string, identity?: PinIdentity) => Promise<void>
  /**
   * Which re-auth factor the backend will require before accepting the new
   * PIN (see security audit run-1 — a valid access token alone is no longer
   * enough to plant/replace a PIN). 'pin' when the account already has one
   * (asks for it via the same keypad UI); 'password' for a first-time setup
   * on a password account; 'google' for a Google-only account setting its
   * very first PIN (signs in to the linked Google account again, as the
   * delete-account flow does). Omit/null when nothing applies.
   */
  identityCheck?: 'pin' | 'password' | 'google' | null
  /** An existing PIN can be turned off from here (it was a bin icon in the Settings row). */
  onRemove?: () => void
  /** Digits of the current PIN, for identityCheck 'pin' */
  currentLength?: number
  /** An older 4-digit PIN has to be replaced: says why and can't be closed */
  required?: boolean
}

const KEYS = ['1','2','3','4','5','6','7','8','9','','0','⌫']

export function PinSetupModal({ open, onClose, onSetPin, identityCheck = null, onRemove, currentLength = PIN_LENGTH, required = false }: PinSetupModalProps) {
  const { t } = useTranslation()
  const [step, setStep] = useState<'identity' | 'enter' | 'confirm' | 'success'>(identityCheck ? 'identity' : 'enter')
  const [identityPin, setIdentityPin] = useState('')
  const [identityPassword, setIdentityPassword] = useState('')
  const [identityGoogleToken, setIdentityGoogleToken] = useState('')
  const [identityError, setIdentityError] = useState<string | null>(null)
  const [first, setFirst] = useState('')
  const [pin, setPin] = useState('')
  const [shake, setShake] = useState(false)
  const [saving, setSaving] = useState(false)

  // Reset to the right starting step whenever the modal is (re)opened, during render.
  const startKey = open ? (identityCheck ?? 'none') : null
  const [lastStartKey, setLastStartKey] = useState(startKey)
  if (startKey !== lastStartKey) {
    setLastStartKey(startKey)
    if (open) setStep(identityCheck ? 'identity' : 'enter')
  }

  // Keyboard input — must be before any conditional return
  useEffect(() => {
    if (!open || step === 'success' || step === 'identity') return
    const onKey = (e: KeyboardEvent) => {
      if (saving) return
      if (e.key >= '0' && e.key <= '9') {
        setPin(prev => prev.length >= PIN_LENGTH ? prev : prev + e.key)
      } else if (e.key === 'Backspace') {
        setPin(p => p.slice(0, -1))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, step, saving])

  // Identity keypad input (currentPin case only — password uses a text input)
  useEffect(() => {
    if (!open || step !== 'identity' || identityCheck !== 'pin') return
    const onKey = (e: KeyboardEvent) => {
      if (saving) return
      if (e.key >= '0' && e.key <= '9') {
        setIdentityPin(prev => prev.length >= currentLength ? prev : prev + e.key)
      } else if (e.key === 'Backspace') {
        setIdentityPin(p => p.slice(0, -1))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, step, identityCheck, saving, currentLength])

  async function trySetPin(newPin: string, identity?: PinIdentity) {
    setSaving(true)
    try {
      await onSetPin(newPin, identity)
      setSaving(false)
      setStep('success')
      setTimeout(() => {
        setStep(identityCheck ? 'identity' : 'enter'); setFirst(''); setPin('')
        setIdentityPin(''); setIdentityPassword(''); setIdentityGoogleToken(''); setIdentityError(null)
        onClose()
      }, 1500)
    } catch {
      setSaving(false)
      setFirst(''); setPin('')
      if (identityCheck) {
        // Most likely cause: wrong current password/PIN — send the user back
        // to re-enter it rather than silently failing on the new-PIN screen.
        setIdentityError(identityCheck === 'password' ? t.auth.wrongPassword : identityCheck === 'google' ? t.auth.googleError : t.profile.incorrectPin)
        setIdentityPin('')
        setIdentityGoogleToken('') // the server wants a brand-new token on the next try
        setStep('identity')
      } else {
        // No identity factor was required (e.g. Google-only first PIN) — a
        // failure here is a network/server error, not a wrong credential.
        setStep('enter')
      }
    }
  }

  // Identity PIN completion — advance to the new-PIN entry once all digits are in
  // (during render: it only moves this component's own step forward)
  if (step === 'identity' && identityCheck === 'pin' && identityPin.length === currentLength && !saving) {
    setIdentityError(null)
    setStep('enter')
  }

  // Pin completion logic — must be before any conditional return.
  // It drives timers and the async save, so it stays an effect.
  useEffect(() => {
    if (pin.length !== PIN_LENGTH || saving || step === 'success' || step === 'identity') return
    if (step === 'enter') {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reacts to the last digit, then timers/save
      setFirst(pin)
      setTimeout(() => { setStep('confirm'); setPin('') }, 150)
    } else {
      if (pin !== first) {
        setShake(true)
        setTimeout(() => { setShake(false); setPin('') }, 600)
      } else {
        const identity = identityCheck === 'pin' ? { currentPin: identityPin }
          : identityCheck === 'password' ? { currentPassword: identityPassword }
          : identityCheck === 'google' ? { googleAccessToken: identityGoogleToken }
          : undefined
        trySetPin(pin, identity)
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pin])

  // Implicit flow: every popup sign-in yields a brand-new access token, which
  // is what the server checks for freshness and for the linked Google account.
  const googleReauth = useGoogleLogin({
    onSuccess: tokenResponse => {
      setIdentityGoogleToken(tokenResponse.access_token)
      setIdentityError(null)
      setStep('enter')
    },
    onError: () => setIdentityError(t.auth.googleError),
    onNonOAuthError: () => { /* popup closed / blocked */ },
  })

  const { panelRef, titleId, dialogProps } = useModalA11y({
    open, resetKey: step,
    onClose: required || saving || step === 'success' ? undefined : () => handleClose(),
    initialFocus: step === 'identity' && identityCheck === 'password' ? 'field' : 'heading',
  })

  if (!open) return null

  function handleClose() {
    setStep(identityCheck ? 'identity' : 'enter'); setFirst(''); setPin('')
    setIdentityPin(''); setIdentityPassword(''); setIdentityGoogleToken(''); setIdentityError(null)
    onClose()
  }

  function submitIdentityPassword() {
    if (!identityPassword) return
    setIdentityError(null)
    setStep('enter')
  }

  if (step === 'success') {
    return (
      <div className="dlg-overlay fade-in">
        <div ref={panelRef} {...dialogProps} className="dlg dlg-in" style={{ maxWidth: 340, alignItems: 'center', gap: 16, paddingTop: 40, paddingBottom: 40 }}>
          <div style={{ width: 56, height: 56, borderRadius: '50%', background: 'rgba(52,211,153,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Check size={28} color="#34d399" />
          </div>
          <p id={titleId} tabIndex={-1} style={{ outline: 'none', fontSize: 18, fontWeight: 700, color: 'var(--text)', textAlign: 'center' }}>{t.pin.pinSet}</p>
          <p style={{ fontSize: 13, color: 'var(--text3)', textAlign: 'center' }}>{t.pin.pinSetDesc}</p>
        </div>
      </div>
    )
  }

  if (step === 'identity') {
    return (
      <div className="dlg-overlay fade-in" onClick={e => { if (e.target === e.currentTarget) handleClose() }}>
        <div ref={panelRef} {...dialogProps} className="dlg dlg-in" style={{ maxWidth: 340 }}>
          <DialogHeader title={t.pin.identityTitle} titleId={titleId} onClose={handleClose} />

          <div style={{ padding: '8px 0 12px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 24 }}>
            {identityCheck === 'google' ? (
              <>
                <p style={{ fontSize: 13, color: 'var(--text3)', textAlign: 'center' }}>{t.pin.identityGoogleHint}</p>
                {identityError && <p style={{ fontSize: 13, color: '#f87171', margin: 0, textAlign: 'center' }}>{identityError}</p>}
                <button
                  type="button"
                  onClick={() => googleReauth()}
                  style={{ height: 44, width: '100%', borderRadius: 10, fontSize: 14, fontWeight: 600, background: 'var(--aurora-fill)', color: 'var(--aurora-on-fill)', border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}
                >
                  {t.auth.continueWithGoogle}
                </button>
              </>
            ) : identityCheck === 'password' ? (
              <>
                <p style={{ fontSize: 13, color: 'var(--text3)', textAlign: 'center' }}>{t.pin.identityPasswordHint}</p>
                {identityError && <p style={{ fontSize: 13, color: '#f87171', margin: 0, textAlign: 'center' }}>{identityError}</p>}
                <input
                  type="password"
                  autoFocus
                  name="current-password"
                  autoComplete="current-password"
                  aria-label={t.profile.currentPassword}
                  placeholder={t.profile.currentPassword}
                  value={identityPassword}
                  onChange={e => setIdentityPassword(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && submitIdentityPassword()}
                  style={{ height: 44, width: '100%', background: 'var(--bg3)', border: '1px solid var(--border2)', borderRadius: 10, color: 'var(--text)', fontSize: 14, padding: '0 14px', outline: 'none', fontFamily: 'inherit', boxSizing: 'border-box' }}
                />
                <button
                  onClick={submitIdentityPassword}
                  disabled={!identityPassword}
                  style={{ height: 44, width: '100%', borderRadius: 10, fontSize: 14, fontWeight: 600, background: 'var(--aurora-fill)', color: 'var(--aurora-on-fill)', border: 'none', cursor: identityPassword ? 'pointer' : 'not-allowed', opacity: identityPassword ? 1 : 0.5, fontFamily: 'inherit' }}
                >
                  {t.common.continue}
                </button>
              </>
            ) : (
              <>
                <p style={{ fontSize: 13, color: 'var(--text3)', textAlign: 'center' }}>{t.pin.identityPinHint}</p>
                {identityError && <p style={{ fontSize: 13, color: '#f87171', margin: 0, textAlign: 'center' }}>{identityError}</p>}
                <div style={{ display: 'flex', gap: 16 }} className={shake ? 'pin-shake' : ''}>
                  {Array.from({ length: currentLength }, (_, i) => (
                    <div key={i} style={{
                      width: 16, height: 16, borderRadius: '50%',
                      background: identityPin.length > i ? 'var(--violet)' : 'transparent',
                      border: '2px solid ' + (identityPin.length > i ? 'var(--violet)' : 'var(--border2)'),
                      transition: 'all 0.15s',
                    }} />
                  ))}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 64px)', gap: 10 }}>
                  {KEYS.map((k, i) => (
                    k === '' ? <div key={i} /> : (
                      <button
                        key={i}
                        onClick={() => {
                          if (saving) return
                          if (k === '⌫') { setIdentityPin(p => p.slice(0, -1)); return }
                          if (identityPin.length < currentLength) setIdentityPin(p => p + k)
                        }}
                        style={{
                          width: 64, height: 64, borderRadius: '50%',
                          background: k === '⌫' ? 'transparent' : 'var(--bg3)',
                          border: k === '⌫' ? 'none' : '1px solid var(--border2)',
                          color: 'var(--text)', fontSize: k === '⌫' ? 18 : 20, fontWeight: 600,
                          cursor: 'pointer', fontFamily: 'inherit',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          opacity: saving ? 0.5 : 1,
                        }}
                      >
                        {k === '⌫' ? <Delete size={18} /> : k}
                      </button>
                    )
                  ))}
                </div>
              </>
            )}
            {onRemove && (
              <button
                type="button"
                onClick={onRemove}
                style={{ background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, fontWeight: 600, color: 'var(--aurora-rose)', padding: 4 }}
              >{t.profile.removePin}</button>
            )}
          </div>
        </div>
      </div>
    )
  }

  const title = step === 'enter' ? t.pin.enterNew : t.pin.confirm
  const sub = step === 'enter' ? (required ? t.pin.upgrade : t.pin.choose) : t.pin.confirmDesc

  return (
    <div className="dlg-overlay fade-in" onClick={e => { if (e.target === e.currentTarget && !required) handleClose() }}>
      <div ref={panelRef} {...dialogProps} className="dlg dlg-in" style={{ maxWidth: 340 }}>
          <DialogHeader title={title} titleId={titleId} onClose={required ? undefined : handleClose} />

        <div style={{ padding: '8px 0 12px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 32 }}>
          <p style={{ fontSize: 13, color: 'var(--text3)', textAlign: 'center' }}>{sub}</p>

          <div style={{ display: 'flex', gap: 16 }} className={shake ? 'pin-shake' : ''}>
            {Array.from({ length: PIN_LENGTH }, (_, i) => (
              <div key={i} style={{
                width: 16, height: 16, borderRadius: '50%',
                background: pin.length > i ? 'var(--violet)' : 'transparent',
                border: '2px solid ' + (pin.length > i ? 'var(--violet)' : 'var(--border2)'),
                transition: 'all 0.15s',
              }} />
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 64px)', gap: 10 }}>
            {KEYS.map((k, i) => (
              k === '' ? <div key={i} /> : (
                <button
                  key={i}
                  onClick={() => {
                    if (saving) return
                    if (k === '⌫') { setPin(p => p.slice(0, -1)); return }
                    if (pin.length < PIN_LENGTH) setPin(p => p + k)
                  }}
                  style={{
                    width: 64, height: 64, borderRadius: '50%',
                    background: k === '⌫' ? 'transparent' : 'var(--bg3)',
                    border: k === '⌫' ? 'none' : '1px solid var(--border2)',
                    color: 'var(--text)', fontSize: k === '⌫' ? 18 : 20, fontWeight: 600,
                    cursor: 'pointer', fontFamily: 'inherit',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    opacity: saving ? 0.5 : 1,
                  }}
                  onPointerDown={e => (e.currentTarget.style.background = 'color-mix(in srgb, var(--aurora-violet) 15%, transparent)')}
                  onPointerUp={e => (e.currentTarget.style.background = k === '⌫' ? 'transparent' : 'var(--bg3)')}
                >
                  {k === '⌫' ? <Delete size={18} /> : k}
                </button>
              )
            ))}
          </div>
        </div>

        <style>{`
          .pin-shake { animation: pinShake 0.5s ease-in-out; }
          @keyframes pinShake {
            0%,100% { transform: translateX(0); }
            20% { transform: translateX(-8px); }
            40% { transform: translateX(8px); }
            60% { transform: translateX(-8px); }
            80% { transform: translateX(8px); }
          }
        `}</style>
      </div>
    </div>
  )
}
