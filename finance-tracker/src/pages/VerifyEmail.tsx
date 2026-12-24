import { useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { useTranslation } from '../i18n'
import { useAuth } from '../context/AuthContext'
import { apiErrorMessage } from '../utils/apiError'
import { authErrorCode } from '../utils/authError'
import { AuthShell } from '../components/AuthShell'
import { authLabelStyle, authInputStyle, authButtonStyle, authErrorStyle, authFooterStyle, authLinkButtonStyle, authSpinnerStyle } from '../components/authStyles'

interface VerifyEmailPageProps {
  token: string
  onNavigateLogin: () => void
  onNavigateForgotPassword: () => void
}

export function VerifyEmailPage({ token, onNavigateLogin, onNavigateForgotPassword }: VerifyEmailPageProps) {
  const { t } = useTranslation()
  const { verifyEmailAndLogin } = useAuth()
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [focused, setFocused] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [badLink, setBadLink] = useState(!token)
  const [isLoading, setIsLoading] = useState(false)

  const handleSubmit = async () => {
    if (!password || isLoading) return
    setError(null)
    setIsLoading(true)
    try {
      await verifyEmailAndLogin(token, password)
      // Signed in: the used token has no business staying in the address bar
      window.location.hash = 'dashboard'
    } catch (err: unknown) {
      if (authErrorCode(err) === 'INVALID_VERIFICATION_LINK') setBadLink(true)
      else setError(apiErrorMessage(err, t.auth.verifyEmailFailed, t))
    } finally {
      setIsLoading(false)
    }
  }

  if (badLink) {
    return (
      <AuthShell title={t.auth.verifyEmailTitle}>
        <p role="alert" style={{ fontFamily: "'Manrope', sans-serif", fontSize: 14, lineHeight: 1.6, margin: 0, color: 'var(--aurora-rose)' }}>{t.auth.verifyEmailError}</p>
        <p style={{ ...authFooterStyle, textAlign: 'left', marginTop: 20 }}>
          <button type="button" onClick={onNavigateLogin} style={authLinkButtonStyle}>{t.auth.backToLogin}</button>
        </p>
      </AuthShell>
    )
  }

  return (
    <AuthShell title={t.auth.verifyEmailTitle} subtitle={t.auth.verifyEmailDesc}>
      {error && <div role="alert" style={authErrorStyle}>{error}</div>}
      <div style={{ marginBottom: 8 }}>
        <label htmlFor="verify-password" style={{ ...authLabelStyle, display: 'block', marginBottom: 8 }}>{t.auth.password}</label>
        <div style={{ position: 'relative' }}>
          <input
            id="verify-password" name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password"
            value={password}
            onChange={e => setPassword(e.target.value)}
            onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
            onKeyDown={e => { if (e.key === 'Enter') void handleSubmit() }}
            style={authInputStyle(focused, true)}
          />
          <button
            type="button"
            onClick={() => setShowPassword(v => !v)}
            tabIndex={-1}
            aria-label={showPassword ? t.auth.hidePasswordLabel : t.auth.showPasswordLabel}
            style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'none', border: 'none', color: 'var(--aurora-lo)', cursor: 'pointer' }}
          >
            {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
      </div>
      <button
        type="button"
        onClick={handleSubmit}
        disabled={isLoading || !password}
        style={authButtonStyle(isLoading ? 'busy' : !password ? 'disabled' : 'idle')}
      >
        {isLoading && <div style={authSpinnerStyle} />}
        {t.auth.verifyEmailBtn}
      </button>
      <p style={{ ...authFooterStyle, lineHeight: 1.6 }}>
        {t.auth.verifyEmailUnknownPassword}<br />
        <button type="button" onClick={onNavigateForgotPassword} style={authLinkButtonStyle}>{t.auth.verifyEmailSetPassword}</button>
      </p>
    </AuthShell>
  )
}
