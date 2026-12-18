import { z } from 'zod'

export const recipeIdSchema = z.number().int().positive().brand<'RecipeId'>()
export const categoryIdSchema = z.number().int().positive().brand<'CategoryId'>()

export const IMAGE_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

export const imageIdSchema = z.string().regex(IMAGE_ID_PATTERN).brand<'ImageId'>()

export type RecipeId = z.infer<typeof recipeIdSchema>
export type CategoryId = z.infer<typeof categoryIdSchema>
export type ImageId = z.infer<typeof imageIdSchema>

export function parseRecipeId(value: unknown): RecipeId {
  return recipeIdSchema.parse(value)
}

export function parseCategoryId(value: unknown): CategoryId {
  return categoryIdSchema.parse(value)
}

export function parseImageId(value: unknown): ImageId {
  return imageIdSchema.parse(value)
}
