import { describe, expect, it } from 'vitest'
import { parseCategoryId, parseRecipeId } from './ids'

describe.each([
  ['parseRecipeId', parseRecipeId],
  ['parseCategoryId', parseCategoryId],
])('%s', (_name, parse) => {
  it.each([1, 7, Number.MAX_SAFE_INTEGER])('accepts %s', (value) => {
    expect(parse(value)).toBe(value)
  })

  it.each([0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 2, '1', 'abc', '', null, undefined, true, {}, [], [1]])(
    'rejects %j',
    (value) => {
      expect(() => parse(value)).toThrow()
    },
  )
})
