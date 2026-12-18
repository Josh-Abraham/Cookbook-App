import { describe, expect, it } from 'vitest'
import { RECIPE_LIMITS, parseCreateRecipeInput } from './recipe'
import { numberedRows, rawRecipeInput } from '../testSupport/fixtures'

describe('save-boundary limits (amendment K)', () => {
  it('accepts values exactly at every limit', () => {
    const atLimit = rawRecipeInput(1, {
      title: 't'.repeat(RECIPE_LIMITS.titleChars),
      totalTime: 'a'.repeat(RECIPE_LIMITS.totalTimeChars),
      yield: 'y'.repeat(RECIPE_LIMITS.yieldChars),
      ingredients: Array.from({ length: RECIPE_LIMITS.rows }, () => 'i'.repeat(RECIPE_LIMITS.rowChars)),
      instructions: Array.from({ length: RECIPE_LIMITS.rows }, () => 's'.repeat(RECIPE_LIMITS.rowChars)),
    })
    expect(() => parseCreateRecipeInput(atLimit)).not.toThrow()
  })

  it.each([
    ['title', { title: 't'.repeat(RECIPE_LIMITS.titleChars + 1) }],
    ['totalTime', { totalTime: 'a'.repeat(RECIPE_LIMITS.totalTimeChars + 1) }],
    ['yield', { yield: 'y'.repeat(RECIPE_LIMITS.yieldChars + 1) }],
    ['ingredient count', { ingredients: numberedRows('i', RECIPE_LIMITS.rows + 1) }],
    ['instruction count', { instructions: numberedRows('s', RECIPE_LIMITS.rows + 1) }],
    ['ingredient length', { ingredients: ['i'.repeat(RECIPE_LIMITS.rowChars + 1)] }],
    ['instruction length', { instructions: ['s'.repeat(RECIPE_LIMITS.rowChars + 1)] }],
  ])('rejects an over-limit %s', (_name, overrides) => {
    expect(() => parseCreateRecipeInput(rawRecipeInput(1, overrides))).toThrow()
  })
})
