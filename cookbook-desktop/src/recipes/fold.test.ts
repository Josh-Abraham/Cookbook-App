import { describe, expect, it } from 'vitest'
import { fold } from './fold'

describe('fold', () => {
  it.each([
    ['Éclair', 'eclair'],
    ['ÉCLAIR', 'eclair'],
    ['crème brûlée', 'creme brulee'],
    ['Señor Ñandú', 'senor nandu'],
    ['', ''],
  ])('folds %j to %j', (input, expected) => {
    expect(fold(input)).toBe(expected)
  })

  it('gives the same result for composed (NFC) and decomposed (NFD) input', () => {
    const composed = 'café'
    const decomposed = 'café'
    expect(composed).not.toBe(decomposed)
    expect(fold(composed)).toBe('cafe')
    expect(fold(decomposed)).toBe('cafe')
  })

  it.each(['ß', 'ø', 'æ', 'Ø', 'Æ'])('leaves %j as its own letter', (letter) => {
    expect(fold(letter)).toBe(letter.toLowerCase())
    expect(fold(letter)).not.toMatch(/^[a-z]+$/)
  })

  it('keeps LIKE wildcards and backslashes untouched', () => {
    expect(fold('50% a_b \\')).toBe('50% a_b \\')
  })
})
