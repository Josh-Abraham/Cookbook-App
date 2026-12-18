import { z } from 'zod'
import { categoryIdSchema, recipeIdSchema } from './ids'
import { imageIdSchema } from '../images'
import type { CategoryId, RecipeId } from './ids'
import type { ImageId } from '../images'

export const RECIPE_LIMITS = { titleChars: 300, totalTimeChars: 300, yieldChars: 300, rows: 500, rowChars: 2000, notesChars: 10000 } as const

export const RECIPE_LAYOUTS = ['sidebar', 'standard', 'across', 'spread', 'photo', 'opener', 'encyclopedia'] as const

export const recipeLayoutSchema = z.enum(RECIPE_LAYOUTS)

export type RecipeLayout = z.infer<typeof recipeLayoutSchema>

const text = z.string().trim().min(1)
const row = text.max(RECIPE_LIMITS.rowChars)

const recipeFieldsShape = {
  title: text.max(RECIPE_LIMITS.titleChars),
  categoryId: categoryIdSchema,
  layout: recipeLayoutSchema,
  totalTime: z.string().trim().max(RECIPE_LIMITS.totalTimeChars),
  yield: z.string().trim().max(RECIPE_LIMITS.yieldChars),
  ingredients: z.array(row).max(RECIPE_LIMITS.rows).readonly(),
  instructions: z.array(row).max(RECIPE_LIMITS.rows).readonly(),
  notes: z.string().trim().max(RECIPE_LIMITS.notesChars),
}

const noPicture = z.object({ kind: z.literal('none') })
const stagedPicture = z.object({ kind: z.literal('staged'), token: z.string() })
const keptPicture = z.object({ kind: z.literal('keep') })

/** A picture choice for something that has none yet: no picture, or a staged one. */
export const newPictureSchema = z.discriminatedUnion('kind', [noPicture, stagedPicture])

export const createRecipeInputSchema = z
  .object({ ...recipeFieldsShape, image: newPictureSchema })
  .readonly()

export const updateRecipeInputSchema = z
  .object({ ...recipeFieldsShape, image: z.discriminatedUnion('kind', [keptPicture, noPicture, stagedPicture]) })
  .readonly()

/** What the renderer sends to create a recipe; a staged token is only a claim until the store promotes it. */
export type CreateRecipeInput = z.infer<typeof createRecipeInputSchema>
export type UpdateRecipeInput = z.infer<typeof updateRecipeInputSchema>
export type RecipeFields = Omit<CreateRecipeInput, 'image'>

/** What the repository is told to do with the recipe's picture, after the store has accepted any staged one. */
export type ImageChange =
  | { readonly kind: 'keep' }
  | { readonly kind: 'none' }
  | { readonly kind: 'set'; readonly imageId: ImageId }

export type NewRecipe = RecipeFields & { readonly image: Exclude<ImageChange, { readonly kind: 'keep' }> }
export type RecipeEdit = RecipeFields & { readonly image: ImageChange }

export interface Recipe {
  readonly id: RecipeId
  readonly title: string
  readonly categoryId: CategoryId
  readonly layout: RecipeLayout
  readonly totalTime: string
  readonly yield: string
  readonly ingredients: readonly string[]
  readonly instructions: readonly string[]
  readonly notes: string
  readonly image: ImageId | null
  readonly createdAt: string
  readonly updatedAt: string
}

/** What a list or table of contents needs of a recipe; the rows come only from get. */
export interface RecipeSummary {
  readonly id: RecipeId
  readonly title: string
  readonly categoryId: CategoryId
  readonly layout: RecipeLayout
  readonly image: ImageId | null
  readonly totalTime: string
  readonly yield: string
  readonly updatedAt: string
}

export function parseCreateRecipeInput(value: unknown): CreateRecipeInput {
  return createRecipeInputSchema.parse(value)
}

export function parseUpdateRecipeInput(value: unknown): UpdateRecipeInput {
  return updateRecipeInputSchema.parse(value)
}

export const recipeSchema = z
  .object({
    id: recipeIdSchema,
    title: z.string(),
    categoryId: categoryIdSchema,
    layout: recipeLayoutSchema,
    totalTime: z.string(),
    yield: z.string(),
    ingredients: z.array(z.string()).readonly(),
    instructions: z.array(z.string()).readonly(),
    notes: z.string(),
    image: imageIdSchema.nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .readonly()
