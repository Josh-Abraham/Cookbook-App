import { describe, expect, it } from 'vitest'
import { sectionRemoval } from './sectionRemoval'

const onRemove = () => undefined

describe('sectionRemoval', () => {
  it('never offers to remove the only section, even when it is empty', () => {
    expect(sectionRemoval({ sectionCount: 1, recipeCount: 0, onRemove })).toEqual({ kind: 'lastSection' })
  })

  it('blocks a section that still has recipes and says how many', () => {
    expect(sectionRemoval({ sectionCount: 7, recipeCount: 3, onRemove })).toEqual({ kind: 'hasRecipes', count: 3 })
  })

  it('offers removal for an empty section when others remain', () => {
    expect(sectionRemoval({ sectionCount: 2, recipeCount: 0, onRemove })).toEqual({ kind: 'allowed', onRemove })
  })
})
