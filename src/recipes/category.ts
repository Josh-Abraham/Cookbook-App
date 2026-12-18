import { z } from 'zod'
import { categoryIdSchema } from './ids'
import { newPictureSchema } from './recipe'
import type { CategoryId } from './ids'
import type { ImageId } from '../images'

export const CATEGORY_NAME_MAX_CHARS = 60

export const SECTION_COLORS = ['sage', 'wheat', 'rose', 'sky', 'lavender', 'mint', 'apricot', 'stone'] as const

export const sectionColorSchema = z.enum(SECTION_COLORS)

export type SectionColor = z.infer<typeof sectionColorSchema>

export const categoryNameSchema = z
  .string()
  .transform((name) => name.normalize('NFC').replace(/\s+/g, ' ').trim())
  .pipe(z.string().min(1).max(CATEGORY_NAME_MAX_CHARS))
  .brand<'CategoryName'>()

export const categoryNameInputSchema = z.object({ name: categoryNameSchema }).readonly()

export const createCategoryInputSchema = z
  .object({ name: categoryNameSchema, color: sectionColorSchema, image: newPictureSchema })
  .readonly()

export const categoryPictureInputSchema = newPictureSchema.readonly()

export const categoryOrderSchema = z.array(categoryIdSchema).readonly()

export type CategoryName = z.infer<typeof categoryNameSchema>

/** What the renderer sends to create a section: the name is plain text until the main process parses it. */
export type CreateCategoryRequest = z.input<typeof createCategoryInputSchema>
/** A parsed create request; a staged token is only a claim until the store promotes it. */
export type CreateCategoryInput = z.infer<typeof createCategoryInputSchema>
export type CategoryPictureInput = z.infer<typeof categoryPictureInputSchema>

/** What the repository stores for a new section, after the store has accepted any staged picture. */
export interface NewCategory {
  readonly name: CategoryName
  readonly color: SectionColor
  readonly image: ImageId | null
}

export interface Category {
  readonly id: CategoryId
  readonly name: string
  readonly color: SectionColor
  readonly image: ImageId | null
}

/** A section with how many recipes it holds. */
export type CategorySummary = Category & { readonly recipeCount: number }

export function parseCategoryNameInput(value: unknown): { readonly name: CategoryName } {
  return categoryNameInputSchema.parse(value)
}

export function parseCreateCategoryInput(value: unknown): CreateCategoryInput {
  return createCategoryInputSchema.parse(value)
}

export function parseCategoryPictureInput(value: unknown): CategoryPictureInput {
  return categoryPictureInputSchema.parse(value)
}

export function parseCategoryOrder(value: unknown): readonly z.infer<typeof categoryIdSchema>[] {
  return categoryOrderSchema.parse(value)
}
