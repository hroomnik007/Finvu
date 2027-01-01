import { useState, useRef, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown } from 'lucide-react'
import { useSettingsContext } from '../context/SettingsContext'

const LANGS = [
  { code: 'sk', flag: '🇸🇰', label: 'SK', name: 'Slovenčina' },
  { code: 'cs', flag: '🇨🇿', label: 'CS', name: 'Čeština' },
  { code: 'pl', flag: '🇵🇱', label: 'PL', name: 'Polski' },
  { code: 'hu', flag: '🇭🇺', label: 'HU', name: 'Magyar' },
  { code: 'en', flag: '🇬🇧', label: 'EN', name: 'English' },
] as const

/** Own name of the language a locale ("sk-SK") belongs to. */
// eslint-disable-next-line react-refresh/only-export-components
export function languageName(locale: string): string | undefined {
  return LANGS.find(l => l.code === locale.slice(0, 2))?.name
}

interface LanguageSwitcherProps {
  onLanguageChange?: (lang: string) => void
  variant?: 'compact' | 'full'
}

export function LanguageSwitcher({ onLanguageChange, variant = 'compact' }: LanguageSwitcherProps) {
  const { settings, updateSettings } = useSettingsContext()
  const current = settings.language || 'sk'
  const [open, setOpen] = useState(false)
  const wrapperRef = useRef<HTMLDivElement>(null)
  const btnRef = useRef<HTMLButtonElement>(null)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const [dropPos, setDropPos] = useState<{ top: number; left?: number; right?: number; width: number } | null>(null)

  const currentLang = LANGS.find(l => l.code === current) ?? LANGS[0]
  const isCompact = variant === 'compact'

  function openDropdown() {
    if (btnRef.current) {
      const r = btnRef.current.getBoundingClientRect()
      if (isCompact) {
        setDropPos({ top: r.bottom + 6, right: window.innerWidth - r.right, width: 170 })
      } else {
        setDropPos({ top: r.bottom + 6, left: r.left, width: r.width })
      }
    }
    setOpen(true)
  }

  useEffect(() => {
    if (!open) return
    function handleClick(e: MouseEvent) {
      const target = e.target as Node
      // The dropdown is portaled to <body>, so it is not a DOM descendant of
      // wrapperRef — check both the trigger wrapper and the portaled dropdown
      // before treating a click as "outside" (otherwise the mousedown would
      // close the menu before an option's onClick could fire).
      if (wrapperRef.current?.contains(target)) return
      if (dropdownRef.current?.contains(target)) return
      setOpen(false)
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [open])

  function handleChange(code: string) {
    updateSettings({ language: code })
    onLanguageChange?.(code)
    setOpen(false)
  }

  return (
    <div ref={wrapperRef} style={{ position: 'relative', display: isCompact ? 'inline-block' : 'block', width: isCompact ? undefined : 170 }}>
      <button
        ref={btnRef}
        type="button"
        className={isCompact ? 'hit-44' : undefined}
        onClick={() => (open ? setOpen(false) : openDropdown())}
        style={{
          display: 'flex', alignItems: 'center', gap: 6,
          width: '100%',
          padding: isCompact ? '6px 10px' : '0 16px',
          borderRadius: isCompact ? 8 : 99,
          height: isCompact ? undefined : 40,
          cursor: 'pointer',
          background: isCompact ? 'var(--aurora-glass)' : 'var(--aurora-soft)',
          border: isCompact ? '1px solid var(--aurora-gline)' : 'none',
          color: 'var(--aurora-hi)',
          fontSize: isCompact ? 12 : 13,
          fontWeight: 600,
          fontFamily: "'Manrope', sans-serif",
          letterSpacing: isCompact ? '0.04em' : 'normal',
          transition: 'background 0.15s',
        }}
      >
        <span style={{ fontSize: isCompact ? 14 : 16 }}>{currentLang.flag}</span>
        <span style={{ flex: 1, textAlign: 'left' }}>{isCompact ? currentLang.label : currentLang.name}</span>
        <ChevronDown
          size={13}
          style={{ opacity: 0.55, transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s', flexShrink: 0 }}
        />
      </button>

      {open && dropPos && createPortal(
        <div ref={dropdownRef} style={{
          position: 'fixed',
          top: dropPos.top,
          left: dropPos.left,
          right: dropPos.right,
          width: dropPos.width,
          background: 'var(--aurora-panel)',
          border: '1px solid var(--aurora-gline)',
          borderRadius: 10,
          boxShadow: '0 8px 28px rgba(0,0,0,0.38)',
          overflow: 'hidden',
          zIndex: 9000,
          padding: '4px 0',
        }}>
          {LANGS.map(({ code, flag, name }) => {
            const active = current === code
            return (
              <button
                key={code}
                type="button"
                onClick={() => handleChange(code)}
                style={{
                  width: '100%', display: 'flex', alignItems: 'center', gap: 10,
                  padding: '9px 14px', border: 'none', cursor: 'pointer',
                  background: active ? 'var(--aurora-glass)' : 'transparent',
                  color: active ? 'var(--aurora-violet-text)' : 'var(--aurora-hi)',
                  fontSize: 13, fontWeight: active ? 600 : 400,
                  fontFamily: "'Manrope', sans-serif",
                  transition: 'background 0.1s',
                  textAlign: 'left',
                }}
              >
                <span style={{ fontSize: 16 }}>{flag}</span>
                <span>{name}</span>
              </button>
            )
          })}
        </div>,
        document.body
      )}
    </div>
  )
}
