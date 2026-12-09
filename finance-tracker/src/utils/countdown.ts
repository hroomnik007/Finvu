import { pluralText, type PluralForms } from './plural'

/**
 * One colour rule for "o X dní" everywhere (Prehľad, Fixné, desktop and phone):
 * red only when overdue or due today, amber tomorrow, otherwise neutral.
 */
export type CountdownTone = 'alert' | 'soon' | 'neutral'

export function countdownTone(daysUntil: number): CountdownTone {
  return daysUntil <= 0 ? 'alert' : daysUntil === 1 ? 'soon' : 'neutral'
}

export interface CountdownTexts { today: string; overdue: string; tomorrow: string; days: PluralForms }

export function countdownBadge(daysUntil: number, texts: CountdownTexts, locale: string) {
  const tone = countdownTone(daysUntil)
  const text = daysUntil < 0 ? texts.overdue
    : daysUntil === 0 ? texts.today
    : daysUntil === 1 ? texts.tomorrow
    : pluralText(daysUntil, texts.days, locale)
  if (tone === 'alert') return { tone, text, color: 'var(--aurora-rose)', bg: 'rgba(251,113,133,0.15)' }
  if (tone === 'soon') return { tone, text, color: 'var(--aurora-amber)', bg: 'rgba(251,191,36,0.15)' }
  return { tone, text, color: 'var(--aurora-lo)', bg: 'var(--aurora-glass)' }
}
