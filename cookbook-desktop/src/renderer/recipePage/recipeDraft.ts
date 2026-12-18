import type { CategoryId, RecipeLayout } from '../../recipes'
import type { RecipeDraft, StagedPicture } from '../../importing'
import type { RecipeView } from '../../ipc/contract'

export interface TextRow {
  readonly key: string
  readonly text: string
}

export type DraftPicture =
  | { readonly kind: 'keep'; readonly imageUrl: string | null }
  | { readonly kind: 'none' }
  | ({ readonly kind: 'staged' } & StagedPicture)

/** A recipe being added or edited on the book's pages, before it is saved. */
export interface EditDraft {
  readonly title: string
  readonly categoryId: CategoryId
  readonly layout: RecipeLayout
  readonly totalTime: string
  readonly yield: string
  readonly ingredients: readonly TextRow[]
  readonly instructions: readonly TextRow[]
  readonly notes: string
  readonly picture: DraftPicture
}

/** Applies one change to the draft being edited. */
export type DraftChange = (update: (draft: EditDraft) => EditDraft) => void

/** Which field the editing spread puts the cursor in when it opens: none, or the notes box ("+ Add a note"). */
export type EditFocus = 'none' | 'notes'

const NEW_RECIPE_LAYOUT: RecipeLayout = 'sidebar'

export function newRow(text: string): TextRow {
  return { key: crypto.randomUUID(), text }
}

/** An import that found no rows still gets one empty row to type into. */
function rowsOrOneBlank(texts: readonly string[]): TextRow[] {
  return texts.length === 0 ? [newRow('')] : texts.map(newRow)
}

export function blankDraft(categoryId: CategoryId): EditDraft {
  return {
    title: '',
    categoryId,
    layout: NEW_RECIPE_LAYOUT,
    totalTime: '',
    yield: '',
    ingredients: rowsOrOneBlank([]),
    instructions: rowsOrOneBlank([]),
    notes: '',
    picture: { kind: 'none' },
  }
}

export function draftOfImport(imported: RecipeDraft, categoryId: CategoryId): EditDraft {
  return {
    title: imported.title,
    categoryId,
    layout: NEW_RECIPE_LAYOUT,
    totalTime: imported.totalTime,
    yield: imported.yield,
    ingredients: rowsOrOneBlank(imported.ingredients),
    instructions: rowsOrOneBlank(imported.instructions),
    notes: imported.notes,
    picture: imported.image == null ? { kind: 'none' } : { kind: 'staged', ...imported.image },
  }
}

export function draftOfRecipe(recipe: RecipeView): EditDraft {
  return {
    title: recipe.title,
    categoryId: recipe.categoryId,
    layout: recipe.layout,
    totalTime: recipe.totalTime,
    yield: recipe.yield,
    ingredients: recipe.ingredients.map(newRow),
    instructions: recipe.instructions.map(newRow),
    notes: recipe.notes,
    picture: { kind: 'keep', imageUrl: recipe.imageUrl },
  }
}

export function pictureUrl(picture: DraftPicture): string | null {
  return picture.kind === 'none' ? null : picture.imageUrl
}

export function titleMissing(draft: EditDraft): boolean {
  return draft.title.trim() === ''
}

function sameRows(a: readonly TextRow[], b: readonly TextRow[]): boolean {
  return a.length === b.length && a.every((row, index) => row.key === b[index]?.key && row.text === b[index]?.text)
}

/** Whether the draft differs from the one it started as; a replaced or removed picture counts as a change. */
export function draftChanged(initial: EditDraft, current: EditDraft): boolean {
  return (
    initial.title !== current.title ||
    initial.categoryId !== current.categoryId ||
    initial.layout !== current.layout ||
    initial.totalTime !== current.totalTime ||
    initial.yield !== current.yield ||
    initial.notes !== current.notes ||
    initial.picture !== current.picture ||
    !sameRows(initial.ingredients, current.ingredients) ||
    !sameRows(initial.instructions, current.instructions)
  )
}
