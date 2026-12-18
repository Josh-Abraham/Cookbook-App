import type { RecipeId } from './ids'
import type { ImageId } from '../images'
import type { CategoryName, CategorySummary } from './category'
import type { CategoryId } from './ids'
import type { Category, NewRecipe, Recipe, RecipeEdit, RecipeSummary } from './recipe'
import type { RecipeFilter } from './recipeListing'

export interface UpdatedRecipe {
  readonly recipe: Recipe
  /** The picture the recipe had before the update, read in the same transaction; the caller deletes its file when it was replaced or removed. */
  readonly previousImage: ImageId | null
}

export interface RecipeRepository {
  list(filter?: RecipeFilter): RecipeSummary[]
  get(id: RecipeId): Recipe
  create(input: NewRecipe): Recipe
  update(id: RecipeId, input: RecipeEdit): UpdatedRecipe
  /** Returns the deleted recipe's picture, read in the same transaction, so the caller can delete its file. */
  delete(id: RecipeId): ImageId | null
  /** Moves every recipe to the category or none at all. */
  move(ids: readonly RecipeId[], categoryId: CategoryId): void
}

export interface CategoryRepository {
  list(): CategorySummary[]
  create(name: CategoryName): Category
  rename(id: CategoryId, name: CategoryName): Category
  /** The ids must be exactly the current set of categories, each once. */
  reorder(ids: readonly CategoryId[]): void
  /** Only an empty category that is not the last one can be deleted. */
  delete(id: CategoryId): void
}
