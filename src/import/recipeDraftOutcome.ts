import type { ImportOutcome, MissingField, RecipeDraft } from '../domain/importOutcome'
import { RECIPE_LIMITS } from '../domain/recipe'

/** Complete when title, ingredients and instructions are all present; otherwise partial, naming what is missing. */
export function outcomeOfDraft(draft: RecipeDraft): ImportOutcome {
  const missing: MissingField[] = [
    ...(draft.title === '' ? (['title'] as const) : []),
    ...(draft.ingredients.length === 0 ? (['ingredients'] as const) : []),
    ...(draft.instructions.length === 0 ? (['instructions'] as const) : []),
  ]
  return missing.length === 0 ? { kind: 'complete', draft } : { kind: 'partial', draft, missing }
}

function limitedRows(rows: readonly string[]): string[] {
  return rows.slice(0, RECIPE_LIMITS.rows).map((row) => row.slice(0, RECIPE_LIMITS.rowChars))
}

/** The draft cut down to the limits the save boundary enforces. */
export function limitedDraft(draft: RecipeDraft): RecipeDraft {
  return {
    title: draft.title.slice(0, RECIPE_LIMITS.titleChars),
    totalTime: draft.totalTime.slice(0, RECIPE_LIMITS.totalTimeChars),
    yield: draft.yield.slice(0, RECIPE_LIMITS.yieldChars),
    ingredients: limitedRows(draft.ingredients),
    instructions: limitedRows(draft.instructions),
    notes: draft.notes.slice(0, RECIPE_LIMITS.notesChars),
  }
}
