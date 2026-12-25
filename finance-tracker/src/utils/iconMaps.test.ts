import { describe, expect, it } from 'vitest'
import { CATEGORY_ICON_MAP } from './categoryIcons'
import { SAVINGS_ICON_MAP } from './savingsIcons'

describe('icon maps', () => {
  it('miss on names every object inherits, so callers use their default icon', () => {
    for (const map of [CATEGORY_ICON_MAP, SAVINGS_ICON_MAP]) {
      for (const key of ['constructor', '__proto__', 'valueOf', 'toString']) expect(map[key]).toBeUndefined()
      expect(map['🚗']).toBeDefined()
    }
  })
})
