import { describe, expect, it } from 'vitest'
import { CATEGORY_NAME_MAX_CHARS, parseCategoryNameInput, parseCategoryOrder } from './category'

const nameOf = (raw: unknown): string => parseCategoryNameInput({ name: raw }).name

describe('category name normalization', () => {
  it('trims, collapses internal whitespace and converts to NFC', () => {
    expect(nameOf('  Soups \t\n  and   Salads  ')).toBe('Soups and Salads')
    expect(nameOf('Café')).toBe('Café')
  })

  it('counts length after normalization', () => {
    expect(nameOf('é'.repeat(CATEGORY_NAME_MAX_CHARS))).toBe('é'.repeat(CATEGORY_NAME_MAX_CHARS))
    expect(nameOf(`${'a'.repeat(30)}      ${'b'.repeat(29)}`)).toHaveLength(60)
  })

  it.each([
    ['empty', ''],
    ['only spaces', '   \t '],
    ['61 characters', 'a'.repeat(61)],
    ['61 characters after trimming', ` ${'a'.repeat(61)} `],
    ['a number', 5],
    ['null', null],
    ['undefined', undefined],
  ])('rejects %s', (_label, raw) => {
    expect(() => parseCategoryNameInput({ name: raw })).toThrow()
  })

  it.each([
    ['1 character', 'a'],
    ['60 characters', 'a'.repeat(60)],
    ['60 characters with padding', `  ${'a'.repeat(60)}  `],
  ])('accepts %s', (_label, raw) => {
    expect(nameOf(raw).length).toBeGreaterThanOrEqual(1)
    expect(nameOf(raw).length).toBeLessThanOrEqual(60)
  })

  it.each([[null], [undefined], ['Sides'], [[]], [{}], [{ nam: 'x' }]])('rejects the input shape %j', (input) => {
    expect(() => parseCategoryNameInput(input)).toThrow()
  })
})

describe('category order parsing', () => {
  it('accepts a list of positive integers', () => {
    expect(parseCategoryOrder([3, 1, 2])).toEqual([3, 1, 2])
  })

  it.each([['1,2'], [null], [{}], [[1, '2']], [[1.5]], [[0]], [[-1]], [[null]], [[[1]]]])('rejects %j', (value) => {
    expect(() => parseCategoryOrder(value)).toThrow()
  })
})
