import { describe, expect, it } from 'vitest'
import { firstFreeSwatch, tabLabel } from './sectionLook'

describe('tabLabel', () => {
  it('keeps a name of 11 characters whole, even with a space', () => {
    expect(tabLabel('Big Dinners')).toBe('Big Dinners')
    expect(tabLabel('Big Dinners!')).toBe('Big')
  })

  it('shortens a longer name to its first word, splitting on spaces and ampersands', () => {
    expect(tabLabel('Soups & Salads')).toBe('Soups')
    expect(tabLabel('Desserts&Baked Goods')).toBe('Desserts')
  })
})

describe('firstFreeSwatch', () => {
  it('picks the first swatch not already used', () => {
    expect(firstFreeSwatch([])).toBe('sage')
    expect(firstFreeSwatch(['sage', 'rose'])).toBe('wheat')
  })

  it('falls back to the first swatch when all are used', () => {
    expect(
      firstFreeSwatch(['sage', 'wheat', 'rose', 'sky', 'lavender', 'mint', 'apricot', 'stone']),
    ).toBe('sage')
  })
})
