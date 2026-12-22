import { ArrowLeftRight } from 'lucide-react'
import { useTranslation } from '../i18n'

/** Row icon of a transfer between household members: neutral, not a category. */
export function TransferIcon({ size = 38 }: { size?: number }) {
  return (
    <div style={{ width: size, height: size, borderRadius: size < 36 ? 10 : 12, background: 'color-mix(in srgb, var(--aurora-lo) 18%, transparent)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
      <ArrowLeftRight size={Math.round(size * 0.45)} color="var(--aurora-lo)" strokeWidth={1.8} aria-hidden />
    </div>
  )
}

/** "Prevod v domácnosti" switch in the expense and income forms, with one line on what it does. */
export function TransferToggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  const { t } = useTranslation()
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}>
      <button
        type="button"
        aria-pressed={value}
        onClick={() => onChange(!value)}
        style={{
          display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 11px', borderRadius: 12, cursor: 'pointer',
          border: '1px solid transparent', fontFamily: "'Manrope', sans-serif", fontSize: 13, fontWeight: 600,
          background: value ? 'var(--aurora-hi)' : 'var(--aurora-glass)', color: value ? 'var(--aurora-bg)' : 'var(--aurora-hi)',
        }}
      >
        <ArrowLeftRight size={13} aria-hidden /> {t.household.transfer}
      </button>
      {value && <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)', lineHeight: 1.4 }}>{t.household.transferHint}</span>}
    </div>
  )
}
