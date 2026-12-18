import { z } from 'zod'
import { categoryIdSchema } from './ids'
import type { Category } from './recipe'

export const CATEGORY_NAME_MAX_CHARS = 60

export const categoryNameSchema = z
  .string()
  .transform((name) => name.normalize('NFC').replace(/\s+/g, ' ').trim())
  .pipe(z.string().min(1).max(CATEGORY_NAME_MAX_CHARS))
  .brand<'CategoryName'>()

export const categoryNameInputSchema = z.object({ name: categoryNameSchema }).readonly()

export const categoryOrderSchema = z.array(categoryIdSchema).readonly()

export type CategoryName = z.infer<typeof categoryNameSchema>

/** A section with how many recipes it holds. */
export type CategorySummary = Category & { readonly recipeCount: number }

export function parseCategoryNameInput(value: unknown): { readonly name: CategoryName } {
  return categoryNameInputSchema.parse(value)
}

export function parseCategoryOrder(value: unknown): readonly z.infer<typeof categoryIdSchema>[] {
  return categoryOrderSchema.parse(value)
}
