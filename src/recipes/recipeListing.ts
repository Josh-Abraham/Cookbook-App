import { z } from 'zod'
import { categoryIdSchema, recipeIdSchema } from './ids'
import type { RecipeSummary } from './recipe'

export const SEARCH_QUERY_MAX_CHARS = 200
export const MOVE_MAX_RECIPES = 500

const query = z.string().transform((value) => value.trim().slice(0, SEARCH_QUERY_MAX_CHARS))

export const recipeFilterSchema = z
  .object({ categoryId: categoryIdSchema.optional() })
  .readonly()
  .default({})

export const moveRecipesInputSchema = z
  .object({ ids: z.array(recipeIdSchema).min(1).max(MOVE_MAX_RECIPES).readonly(), categoryId: categoryIdSchema })
  .readonly()

/** Where in a recipe a search matched; only an ingredient match carries the matching line. */
export type RecipeMatch =
  | { readonly kind: 'ingredient'; readonly text: string }
  | { readonly kind: 'title' | 'method' | 'notes' }

export interface RecipeSearchHit {
  readonly recipe: RecipeSummary
  readonly match: RecipeMatch
}

/** Which recipes a list call wants: one section, or every recipe when absent. Text search is search(), not a list filter. */
export type RecipeFilter = z.infer<typeof recipeFilterSchema>
export type MoveRecipesInput = z.infer<typeof moveRecipesInputSchema>

export function parseRecipeFilter(value: unknown): RecipeFilter {
  return recipeFilterSchema.parse(value)
}

export function parseSearchQuery(value: unknown): string {
  return query.parse(value)
}

export function parseMoveRecipesInput(value: unknown): MoveRecipesInput {
  return moveRecipesInputSchema.parse(value)
}
