import { describe, expect, it } from 'vitest'
import { parseCategoryId } from '../../recipes'
import { withBlankRow, withoutRow, withRowMoved, withRowText } from './draftRows'
import { blankDraft, draftOfImport } from './recipeDraft'

const draft = draftOfImport(
  { title: 't', totalTime: '', yield: '', ingredients: ['a', 'b', 'c'], instructions: ['x', 'y'], notes: '' },
  parseCategoryId(1),
)
const texts = (rows: typeof draft.ingredients) => rows.map((row) => row.text)

describe('draft rows', () => {
  it('adds an empty row at the end of only that field', () => {
    const next = withBlankRow(draft, 'ingredients')
    expect(texts(next.ingredients)).toEqual(['a', 'b', 'c', ''])
    expect(texts(next.instructions)).toEqual(['x', 'y'])
  })

  it('edits only the row with that key', () => {
    const key = draft.ingredients[1]?.key ?? ''
    const next = withRowText(draft, 'ingredients', key, 'B!')
    expect(texts(next.ingredients)).toEqual(['a', 'B!', 'c'])
    expect(next.ingredients.map((row) => row.key)).toEqual(draft.ingredients.map((row) => row.key))
    expect(texts(next.instructions)).toEqual(['x', 'y'])
  })

  it('removes only the row with that key', () => {
    const key = draft.instructions[0]?.key ?? ''
    const next = withoutRow(draft, 'instructions', key)
    expect(texts(next.instructions)).toEqual(['y'])
    expect(texts(next.ingredients)).toEqual(['a', 'b', 'c'])
  })

  it('leaves zero rows when the last one is removed, and a row can then be added back', () => {
    const blank = blankDraft(parseCategoryId(1))
    const emptied = withoutRow(blank, 'ingredients', blank.ingredients[0]?.key ?? '')
    expect(emptied.ingredients).toEqual([])
    expect(texts(withBlankRow(emptied, 'ingredients').ingredients)).toEqual([''])
  })

  it('gives each added row its own key', () => {
    const next = withBlankRow(withBlankRow(draft, 'ingredients'), 'ingredients')
    const keys = next.ingredients.map((row) => row.key)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('moves a row up or down past its neighbour, in only that field', () => {
    const key = draft.ingredients[1]?.key ?? ''
    expect(texts(withRowMoved(draft, 'ingredients', key, 'up').ingredients)).toEqual(['b', 'a', 'c'])
    const down = withRowMoved(draft, 'ingredients', key, 'down')
    expect(texts(down.ingredients)).toEqual(['a', 'c', 'b'])
    expect(texts(down.instructions)).toEqual(['x', 'y'])
  })

  it('leaves the rows alone when the row is already at that end', () => {
    const first = draft.instructions[0]?.key ?? ''
    const last = draft.instructions[1]?.key ?? ''
    expect(withRowMoved(draft, 'instructions', first, 'up')).toBe(draft)
    expect(withRowMoved(draft, 'instructions', last, 'down')).toBe(draft)
  })
})
