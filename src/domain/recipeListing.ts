import { z } from 'zod'
import { categoryIdSchema, recipeIdSchema } from './ids'

export const SEARCH_QUERY_MAX_CHARS = 200
export const MOVE_MAX_RECIPES = 500

const query = z.string().transform((value) => value.trim().slice(0, SEARCH_QUERY_MAX_CHARS))

export const recipeFilterSchema = z
  .object({ categoryId: categoryIdSchema.optional(), query: query.optional() })
  .readonly()
  .default({})

export const moveRecipesInputSchema = z
  .object({ ids: z.array(recipeIdSchema).min(1).max(MOVE_MAX_RECIPES).readonly(), categoryId: categoryIdSchema })
  .readonly()

/** Which recipes a list call wants: one section and/or a search text; both absent means every recipe. */
export type RecipeFilter = z.infer<typeof recipeFilterSchema>
export type MoveRecipesInput = z.infer<typeof moveRecipesInputSchema>

export function parseRecipeFilter(value: unknown): RecipeFilter {
  return recipeFilterSchema.parse(value)
}

export function parseMoveRecipesInput(value: unknown): MoveRecipesInput {
  return moveRecipesInputSchema.parse(value)
}
