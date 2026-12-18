import { describe, expect, it } from 'vitest'
import { describeMatch, resultLabel } from './matchWording'

describe('describeMatch', () => {
  it('words each kind of match after the section name', () => {
    expect(describeMatch('Mains', { kind: 'title' })).toBe('Mains')
    expect(describeMatch('Mains', { kind: 'ingredient', text: 'basil' })).toBe('Mains · ingredient: basil')
    expect(describeMatch('Mains', { kind: 'method' })).toBe('Mains · in the method')
    expect(describeMatch('Mains', { kind: 'notes' })).toBe('Mains · in the notes')
  })
})

describe('resultLabel', () => {
  it('words none, one and many', () => {
    expect(resultLabel(0)).toBe('No recipes match')
    expect(resultLabel(1)).toBe('1 recipe found')
    expect(resultLabel(2)).toBe('2 recipes found')
  })
})
