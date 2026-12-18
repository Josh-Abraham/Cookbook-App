import type { CreateRecipeInput, UpdateRecipeInput } from '../../recipes'
import type { EditDraft, TextRow } from '../recipePage/recipeDraft'

function nonBlankTexts(rows: readonly TextRow[]): string[] {
  return rows.map((row) => row.text).filter((text) => text.trim() !== '')
}

function fieldsOf(draft: EditDraft) {
  return {
    title: draft.title,
    categoryId: draft.categoryId,
    layout: draft.layout,
    totalTime: draft.totalTime,
    yield: draft.yield,
    ingredients: nonBlankTexts(draft.ingredients),
    instructions: nonBlankTexts(draft.instructions),
    notes: draft.notes,
  }
}

/** What to send to save changes to an existing recipe; blank rows are dropped. */
export function updateInputOf(draft: EditDraft): UpdateRecipeInput {
  const { picture } = draft
  return { ...fieldsOf(draft), image: picture.kind === 'staged' ? { kind: 'staged', token: picture.token } : { kind: picture.kind } }
}

/** What to send to add a new recipe: it has no earlier picture to keep. */
export function createInputOf(draft: EditDraft): CreateRecipeInput {
  const { picture } = draft
  return { ...fieldsOf(draft), image: picture.kind === 'staged' ? { kind: 'staged', token: picture.token } : { kind: 'none' } }
}
