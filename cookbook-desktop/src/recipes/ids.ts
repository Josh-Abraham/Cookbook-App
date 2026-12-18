import { z } from 'zod'

export const recipeIdSchema = z.number().int().positive().brand<'RecipeId'>()
export const categoryIdSchema = z.number().int().positive().brand<'CategoryId'>()

export type RecipeId = z.infer<typeof recipeIdSchema>
export type CategoryId = z.infer<typeof categoryIdSchema>

export function parseRecipeId(value: unknown): RecipeId {
  return recipeIdSchema.parse(value)
}

export function parseCategoryId(value: unknown): CategoryId {
  return categoryIdSchema.parse(value)
}
