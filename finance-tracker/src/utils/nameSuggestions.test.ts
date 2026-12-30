import { describe, expect, it } from 'vitest'
import { nameSuggestions } from './nameSuggestions'

const row = (note: string, categoryId = 'food') => ({ note, categoryId })

describe('nameSuggestions', () => {
  const rows = [row('Tenis', 'fun'), row('Tesco', 'home'), row('TESCO '), row('Terno'), row('Nové Tesco'), row('Káva')]
  it('offers the most used names that start with the text, then a word inside', () => {
    expect(nameSuggestions(rows, 'te', 5).map(s => s.name)).toEqual(['Tesco', 'Tenis', 'Terno', 'Nové Tesco'])
    expect(nameSuggestions(rows, 'te')).toHaveLength(3)
  })
  it('keeps the category of the latest row and ignores accents', () => {
    expect(nameSuggestions(rows, 'TES')[0]).toEqual({ name: 'Tesco', categoryId: 'home' })
    expect(nameSuggestions(rows, 'kav')).toEqual([{ name: 'Káva', categoryId: 'food' }])
  })
  it('is empty for no text, an exact name and transfers', () => {
    expect(nameSuggestions(rows, ' ')).toEqual([])
    expect(nameSuggestions(rows, 'tenis')).toEqual([])
    expect(nameSuggestions([{ ...row('Terka'), transfer: true }], 'te')).toEqual([])
  })
})
