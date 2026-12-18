import { describe, expect, it } from 'vitest'
import { parseImageId } from '../../images'
import { parseCategoryId, parseRecipeId } from '../../recipes'
import type { RecipeView } from '../../ipc/contract'
import type { RecipeDraft } from '../../importing'
import { withBlankRow, withoutRow, withRowMoved, withRowText } from './draftRows'
import { blankDraft, draftChanged, draftOfImport, draftOfRecipe, titleMissing } from './recipeDraft'
import type { EditDraft } from './recipeDraft'

const section = parseCategoryId(3)
const token = parseImageId('11111111-1111-4111-8111-111111111111')

const imported: RecipeDraft = {
  title: 'Pancakes',
  totalTime: '20 min',
  yield: '4',
  ingredients: ['flour', 'milk'],
  instructions: ['mix', 'fry'],
  notes: 'fluffy',
}

const stored: RecipeView = {
  id: parseRecipeId(9),
  title: 'Stew',
  categoryId: parseCategoryId(2),
  layout: 'spread',
  totalTime: '2 h',
  yield: '6',
  ingredients: ['beef', 'carrot'],
  instructions: ['simmer'],
  notes: 'better next day',
  imageUrl: 'cookbook-image://stew',
  createdAt: '2026-01-01',
  updatedAt: '2026-01-02',
}

const texts = (rows: EditDraft['ingredients']) => rows.map((row) => row.text)

describe('blankDraft', () => {
  it('starts as a sidebar recipe in the chosen section with no picture and one empty row each', () => {
    const draft = blankDraft(section)
    expect(draft).toMatchObject({ layout: 'sidebar', categoryId: section, picture: { kind: 'none' }, title: '' })
    expect(texts(draft.ingredients)).toEqual([''])
    expect(texts(draft.instructions)).toEqual([''])
  })
})

describe('draftOfImport', () => {
  it('copies the imported fields into the chosen section', () => {
    const draft = draftOfImport(imported, section)
    expect(draft).toMatchObject({ title: 'Pancakes', totalTime: '20 min', yield: '4', notes: 'fluffy', categoryId: section, layout: 'sidebar' })
    expect(texts(draft.ingredients)).toEqual(['flour', 'milk'])
    expect(texts(draft.instructions)).toEqual(['mix', 'fry'])
    expect(draft.picture).toEqual({ kind: 'none' })
  })

  it('gives one empty row where the import found no ingredients or no method', () => {
    const draft = draftOfImport({ ...imported, ingredients: [], instructions: [] }, section)
    expect(texts(draft.ingredients)).toEqual([''])
    expect(texts(draft.instructions)).toEqual([''])
  })

  it('makes a staged import picture the draft picture', () => {
    const draft = draftOfImport({ ...imported, image: { token, imageUrl: 'staged://x' } }, section)
    expect(draft.picture).toEqual({ kind: 'staged', token, imageUrl: 'staged://x' })
  })

  it('has no picture when the import picture is null', () => {
    expect(draftOfImport({ ...imported, image: null }, section).picture).toEqual({ kind: 'none' })
  })
})

describe('draftOfRecipe', () => {
  it('keeps layout, section, rows and the picture address', () => {
    const draft = draftOfRecipe(stored)
    expect(draft).toMatchObject({ layout: 'spread', categoryId: stored.categoryId, title: 'Stew', picture: { kind: 'keep', imageUrl: 'cookbook-image://stew' } })
    expect(texts(draft.ingredients)).toEqual(['beef', 'carrot'])
    expect(texts(draft.instructions)).toEqual(['simmer'])
  })

  it('keeps a recipe with no picture as keep with a null address', () => {
    expect(draftOfRecipe({ ...stored, imageUrl: null }).picture).toEqual({ kind: 'keep', imageUrl: null })
  })
})

describe('titleMissing', () => {
  it.each(['', '   ', '\t\n'])('is true for %j', (title) => {
    expect(titleMissing({ ...blankDraft(section), title })).toBe(true)
  })

  it('is false for a real name', () => {
    expect(titleMissing({ ...blankDraft(section), title: ' Soup ' })).toBe(false)
  })
})

describe('draftChanged', () => {
  const initial = draftOfRecipe(stored)
  const ingredientKey = initial.ingredients[0]?.key ?? ''

  it('is false for the untouched draft and for a copy of it', () => {
    expect(draftChanged(initial, initial)).toBe(false)
    expect(draftChanged(initial, { ...initial })).toBe(false)
  })

  it.each<[string, (draft: EditDraft) => EditDraft]>([
    ['title', (draft) => ({ ...draft, title: 'Stew!' })],
    ['section', (draft) => ({ ...draft, categoryId: section })],
    ['layout', (draft) => ({ ...draft, layout: 'sidebar' })],
    ['total time', (draft) => ({ ...draft, totalTime: '3 h' })],
    ['yield', (draft) => ({ ...draft, yield: '8' })],
    ['notes', (draft) => ({ ...draft, notes: 'x' })],
    ['ingredient text', (draft) => withRowText(draft, 'ingredients', ingredientKey, 'beef!')],
    ['instruction text', (draft) => withRowText(draft, 'instructions', draft.instructions[0]?.key ?? '', 'boil')],
    ['row order', (draft) => withRowMoved(draft, 'ingredients', ingredientKey, 'down')],
    ['removed row', (draft) => withoutRow(draft, 'instructions', draft.instructions[0]?.key ?? '')],
    ['added blank row', (draft) => withBlankRow(draft, 'ingredients')],
    ['picture removed', (draft) => ({ ...draft, picture: { kind: 'none' } })],
    ['picture replaced by another address', (draft) => ({ ...draft, picture: { kind: 'keep', imageUrl: 'cookbook-image://other' } })],
    ['picture staged', (draft) => ({ ...draft, picture: { kind: 'staged', token, imageUrl: 'cookbook-image://stew' } })],
  ])('is true when the %s changes', (_name, change) => {
    expect(draftChanged(initial, change(initial))).toBe(true)
  })

  it('is false when typing is undone back to the original', () => {
    const typed = withRowText(initial, 'ingredients', ingredientKey, 'beefy')
    const undone = withRowText(typed, 'ingredients', ingredientKey, 'beef')
    expect(draftChanged(initial, undone)).toBe(false)
  })

  it('is false when a row is moved down and back up', () => {
    const there = withRowMoved(initial, 'ingredients', ingredientKey, 'down')
    expect(draftChanged(initial, withRowMoved(there, 'ingredients', ingredientKey, 'up'))).toBe(false)
  })

  it('is true when a picture is swapped for another with the same address', () => {
    const staged = draftOfImport({ ...imported, image: { token, imageUrl: 'staged://x' } }, section)
    const swapped = { ...staged, picture: { kind: 'staged' as const, token: parseImageId('22222222-2222-4222-8222-222222222222'), imageUrl: 'staged://x' } }
    expect(draftChanged(staged, swapped)).toBe(true)
  })
})
