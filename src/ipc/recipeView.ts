import type { ImageId } from '../domain/ids'
import type { Recipe, RecipeSummary } from '../domain/recipe'
import { imageUrlOf } from '../images/imageUrl'
import type { RecipeSummaryView, RecipeView } from './contract'

function withImageUrl<Item extends { readonly image: ImageId | null }>(item: Item): Omit<Item, 'image'> & { readonly imageUrl: string | null } {
  const { image, ...rest } = item
  return { ...rest, imageUrl: image === null ? null : imageUrlOf('recipe', image) }
}

export function recipeView(recipe: Recipe): RecipeView {
  return withImageUrl(recipe)
}

export function summaryView(summary: RecipeSummary): RecipeSummaryView {
  return withImageUrl(summary)
}
