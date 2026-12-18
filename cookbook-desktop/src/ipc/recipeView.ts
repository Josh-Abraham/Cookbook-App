import type { ImageId } from '../images'
import type { Category, CategorySummary, Recipe, RecipeSearchHit, RecipeSummary } from '../recipes'
import { imageUrlOf } from '../images'
import type { CategorySummaryView, CategoryView, RecipeSearchHitView, RecipeSummaryView, RecipeView } from './contract'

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

export function searchHitView(hit: RecipeSearchHit): RecipeSearchHitView {
  return { recipe: summaryView(hit.recipe), match: hit.match }
}

export function categoryView(category: Category): CategoryView {
  return withImageUrl(category)
}

export function categorySummaryView(summary: CategorySummary): CategorySummaryView {
  return withImageUrl(summary)
}
