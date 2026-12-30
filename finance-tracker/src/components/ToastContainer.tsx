import { AlertCircle, Check, Trophy } from 'lucide-react'
import type { Toast } from '../hooks/useToast'
import { useTranslation } from '../i18n'
import { groupToasts } from '../lib/toastGroups'
import { runToastAction } from '../lib/toastStore'
import { pluralText } from '../utils/plural'

interface ToastContainerProps {
  toasts: Toast[]
}

export function ToastContainer({ toasts }: ToastContainerProps) {
  const { t, locale } = useTranslation()
  const achievementText = (list: Toast[]) => list.length === 1
    ? t.achievements.toastOne.replace('{name}', list[0].message)
    : pluralText(list.length, t.achievements.toastMore, locale)

  return (
    // Bottom, above the nav, and above open modals (z 1000) so an error is
    // visible while the form stays open. The live region is always mounted so
    // screen readers announce new toasts.
    <div data-modal-keep role="status" aria-live="polite" className="toast-stack">
      {groupToasts(toasts).map(({ main, lines, achievements }) => {
        const isError = main.variant === 'error'
        const isTrophy = main.variant === 'achievement'
        return (
          <div key={main.id} className={isError ? 'toast-card is-error' : 'toast-card'}>
            {(isError || isTrophy || main.variant === 'success') && (
              <span aria-hidden className="toast-card-icon">
                {isError ? <AlertCircle size={15} strokeWidth={2.6} /> : isTrophy ? <Trophy size={14} strokeWidth={2.4} /> : <Check size={15} strokeWidth={3} />}
              </span>
            )}
            <span className="toast-card-text">
              <span>{isTrophy ? achievementText(achievements) : main.message}</span>
              {lines.map(line => <small key={line.id}>{line.message}</small>)}
              {!isTrophy && achievements.length > 0 && <small>{achievementText(achievements)}</small>}
            </span>
            {main.action && (
              <button type="button" className="toast-card-action" onClick={() => { void runToastAction(main.id) }}>
                {main.action.label}
              </button>
            )}
          </div>
        )
      })}
    </div>
  )
}
