import { describe, expect, it } from 'vitest'
import { RECIPE_LIMITS } from '../../recipes/recipe'
import { draftOf } from '../../testSupport/pdfSupport'
import { limitedDraft } from '../recipeDraftOutcome'
import { parseRecipeText } from './parseRecipeText'

const draftFrom = (text: string) => draftOf(parseRecipeText(text))

describe('notes from text', () => {
  it('routes a Notes section before the instructions to notes and keeps the steps clean', () => {
    const draft = draftFrom('Soup\nIngredients\n1 onion\nNotes\nUse a sweet onion.\nInstructions\nBoil the onion until soft.')
    expect(draft.notes).toBe('Use a sweet onion.')
    expect(draft.ingredients).toEqual(['1 onion'])
    expect(draft.instructions).toEqual(['Boil the onion until soft.'])
  })

  it('routes a Notes section after the instructions to notes', () => {
    const draft = draftFrom('Soup\nIngredients\n1 onion\nInstructions\nBoil the onion until soft.\nNotes\nKeeps three days.')
    expect(draft.notes).toBe('Keeps three days.')
    expect(draft.instructions).toEqual(['Boil the onion until soft.'])
  })

  it('joins several note rows with newlines and drops the heading line', () => {
    const draft = draftFrom('Soup\nIngredients\n1 onion\nInstructions\nBoil the onion until soft.\nTips:\nFirst tip here.\nSecond tip here.')
    expect(draft.notes).toBe('First tip here.\nSecond tip here.')
    expect(draft.notes).not.toMatch(/tips/i)
  })

  it('leaves notes empty when there is no Notes or Tips section', () => {
    const draft = draftFrom('Soup\nIngredients\n1 onion\nInstructions\nBoil the onion until soft.')
    expect(draft.notes).toBe('')
  })

  it('leaves notes empty for unsectioned text', () => {
    const draft = draftFrom('Soup\n1 cup flour\n1. Mix the flour well.\n2. Bake it.')
    expect(draft.notes).toBe('')
  })

  it('does not copy the notes into the instructions', () => {
    const draft = draftFrom('Soup\nIngredients\n1 onion\nInstructions\nBoil the onion until soft.\nNotes\nUnique remark text.')
    expect(JSON.stringify(draft.instructions)).not.toContain('Unique remark')
  })
})

describe('limitedDraft notes', () => {
  const base = { title: 't', totalTime: '', yield: '', ingredients: [], instructions: [] }

  it('cuts notes to the saved limit', () => {
    expect(limitedDraft({ ...base, notes: 'n'.repeat(RECIPE_LIMITS.notesChars + 1) }).notes).toHaveLength(RECIPE_LIMITS.notesChars)
  })

  it('keeps notes at the limit unchanged', () => {
    const notes = 'n'.repeat(RECIPE_LIMITS.notesChars)
    expect(limitedDraft({ ...base, notes }).notes).toBe(notes)
  })

  it('cuts notes parsed from very long text', () => {
    const long = Array.from({ length: 300 }, (_, index) => `Remark number ${index} ${'x'.repeat(60)}.`).join('\n')
    const draft = draftFrom(`Soup\nIngredients\n1 onion\nInstructions\nBoil the onion until soft.\nNotes\n${long}`)
    expect(draft.notes.length).toBeLessThanOrEqual(RECIPE_LIMITS.notesChars)
    expect(draft.notes.length).toBeGreaterThan(9000)
  })
})
