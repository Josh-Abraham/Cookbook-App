import type { RecipeId } from './ids'
import type { ImageId } from '../images'
import type { Category, CategoryName, CategorySummary, NewCategory } from './category'
import type { CategoryId } from './ids'
import type { NewRecipe, Recipe, RecipeEdit, RecipeSummary } from './recipe'
import type { RecipeFilter, RecipeSearchHit } from './recipeListing'

export interface UpdatedRecipe {
  readonly recipe: Recipe
  /** The picture the recipe had before the update, read in the same transaction; the caller deletes its file when it was replaced or removed. */
  readonly previousImage: ImageId | null
}

export interface RecipeRepository {
  list(filter?: RecipeFilter): RecipeSummary[]
  /** Recipes whose title, an ingredient, the method or the notes contain the text, each once, in contents order; blank text finds none. */
  search(query: string): RecipeSearchHit[]
  get(id: RecipeId): Recipe
  create(input: NewRecipe): Recipe
  update(id: RecipeId, input: RecipeEdit): UpdatedRecipe
  /** Returns the deleted recipe's picture, read in the same transaction, so the caller can delete its file. */
  delete(id: RecipeId): ImageId | null
  /** Moves every recipe to the category or none at all. */
  move(ids: readonly RecipeId[], categoryId: CategoryId): void
}

export interface UpdatedCategoryPicture {
  readonly category: Category
  /** The picture the section had before, read in the same transaction; the caller deletes its file when it was replaced or removed. */
  readonly previousImage: ImageId | null
}

export interface CategoryRepository {
  list(): CategorySummary[]
  create(input: NewCategory): Category
  rename(id: CategoryId, name: CategoryName): Category
  setPicture(id: CategoryId, image: ImageId | null): UpdatedCategoryPicture
  /** The ids must be exactly the current set of categories, each once. */
  reorder(ids: readonly CategoryId[]): void
  /** Only an empty category that is not the last one can be deleted. Returns its picture, read in the same transaction, so the caller can delete its file. */
  delete(id: CategoryId): ImageId | null
}
