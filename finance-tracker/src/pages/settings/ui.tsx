// Building blocks shared by every Settings section.
import { createContext, useContext, useId } from 'react'
import type { LucideIcon } from 'lucide-react'
import { ChevronRight } from 'lucide-react'
import { GlassCard } from '../../components/GlassCard'

export function SectionCard({ children }: { children: React.ReactNode }) {
  return (
    <GlassCard radius={18} style={{ padding: 0, overflow: 'hidden' }}>
      {children}
    </GlassCard>
  )
}

export function SectionHeader({ icon: Icon, label }: { icon: LucideIcon; label: string }) {
  return (
    <div style={{ borderBottom: '1px solid var(--aurora-gline)', padding: '14px 20px', display: 'flex', alignItems: 'center', gap: 8 }}>
      <Icon size={13} color="var(--aurora-hi)" />
      <p style={{ fontFamily: "'Outfit', sans-serif", fontSize: 14, color: 'var(--aurora-hi)', fontWeight: 600, margin: 0 }}>
        {label}
      </p>
    </div>
  )
}

// Lets a Toggle inside a SettingRow name itself after the row's label.
const SettingRowLabel = createContext<{ labelId: string; descId?: string } | null>(null)

export function SettingRow({ label, sublabel, children }: { label: string; sublabel?: React.ReactNode; children: React.ReactNode }) {
  const id = useId()
  const labelId = `${id}-label`
  const descId = sublabel ? `${id}-desc` : undefined
  return (
    <div className="settings-row" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', rowGap: 8, gap: 16, padding: '13px 20px' }}>
      <div style={{ minWidth: 0, flex: 1 }}>
        <p id={labelId} style={{ fontFamily: "'Manrope', sans-serif", fontSize: 14, fontWeight: 500, color: 'var(--aurora-hi)', margin: 0 }}>{label}</p>
        {sublabel && <p id={descId} style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)', marginTop: 2 }}>{sublabel}</p>}
      </div>
      <SettingRowLabel.Provider value={{ labelId, descId }}>
        <div style={{ flexShrink: 0 }}>{children}</div>
      </SettingRowLabel.Provider>
    </div>
  )
}

export function ChevronRow({ icon: Icon, iconColor, iconBg, label, sublabel, onClick }: {
  icon: LucideIcon; iconColor: string; iconBg: string; label: string; sublabel?: React.ReactNode; onClick: () => void
}) {
  return (
    <button
      onClick={onClick}
      style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '13px 20px', background: 'transparent', border: 'none', cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left' }}
      onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = 'var(--aurora-hover)' }}
      onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = 'transparent' }}
    >
      <div style={{ width: 34, height: 34, borderRadius: 10, background: iconBg, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <Icon size={16} color={iconColor} />
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 14, fontWeight: 500, color: 'var(--aurora-hi)' }}>{label}</div>
        {sublabel && <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)', marginTop: 2 }}>{sublabel}</div>}
      </div>
      <ChevronRight size={16} style={{ color: 'var(--aurora-faint)', flexShrink: 0 }} />
    </button>
  )
}

export function Toggle({ checked, onChange, disabled }: { checked: boolean; onChange: () => void; disabled?: boolean }) {
  const row = useContext(SettingRowLabel)
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={row?.labelId}
      aria-describedby={row?.descId}
      onClick={onChange}
      disabled={disabled}
      className={`w-12 h-[26px] rounded-full transition-all duration-200 relative flex-shrink-0 ${
        disabled ? 'cursor-not-allowed' : 'cursor-pointer'
      }`}
      // Locked switches dim only the track: a dimmed white knob read as "off"
      style={{
        background: checked
          ? (disabled ? 'color-mix(in srgb, var(--aurora-fill) 55%, var(--toggle-inactive))' : 'var(--aurora-fill)')
          : 'var(--toggle-inactive)',
        opacity: disabled && !checked ? 0.6 : 1,
      }}
    >
      <div
        className={`absolute top-[3px] left-[3px] w-5 h-5 rounded-full shadow-sm transition-transform duration-200 ${
          checked ? 'translate-x-[22px]' : 'translate-x-0'
        }`}
        style={{ background: checked ? 'var(--aurora-on-fill)' : '#fff' }}
      />
    </button>
  )
}
