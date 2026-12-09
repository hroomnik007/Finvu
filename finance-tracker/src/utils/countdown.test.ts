import { describe, expect, it } from 'vitest'
import { countdownBadge, countdownTone } from './countdown'

const texts = { today: 'Dnes!', overdue: 'Po termíne', tomorrow: 'zajtra', days: { one: 'o {n} deň', few: 'o {n} dni', many: 'o {n} dní' } }

describe('countdown colour rule', () => {
  it('red only overdue or today, amber tomorrow, otherwise neutral', () => {
    expect([-2, 0, 1, 2, 3, 7, 11].map(countdownTone)).toEqual(['alert', 'alert', 'soon', 'neutral', 'neutral', 'neutral', 'neutral'])
  })
  it('texts', () => {
    expect([-1, 0, 1, 3, 11].map(d => countdownBadge(d, texts, 'sk').text)).toEqual(['Po termíne', 'Dnes!', 'zajtra', 'o 3 dni', 'o 11 dní'])
  })
})
