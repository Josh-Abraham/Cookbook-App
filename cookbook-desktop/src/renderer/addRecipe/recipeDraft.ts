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
