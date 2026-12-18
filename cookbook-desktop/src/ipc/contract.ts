import type { FileImportOutcome, PasteImportResult } from '../importing'
import type { CategoryId, RecipeId } from '../recipes'
import type { Category, CategoryPictureInput, CategorySummary, CreateCategoryRequest } from '../recipes'
import type { CreateRecipeInput, Recipe, RecipeSearchHit, RecipeSummary, UpdateRecipeInput } from '../recipes'
import type { MoveRecipesInput, RecipeFilter } from '../recipes'
import type { StagedPicture } from '../importing'

export const CHANNELS = {
  recipesList: 'recipes:list',
  recipesSearch: 'recipes:search',
  recipesGet: 'recipes:get',
  recipesCreate: 'recipes:create',
  recipesUpdate: 'recipes:update',
  recipesDelete: 'recipes:delete',
  recipesMove: 'recipes:move',
  recipesImportFromClipboard: 'recipes:importFromClipboard',
  recipesImportFromPdf: 'recipes:importFromPdf',
  recipesImportFromPhotos: 'recipes:importFromPhotos',
  imagesStageFromFile: 'images:stageFromFile',
  categoriesList: 'categories:list',
  categoriesCreate: 'categories:create',
  categoriesRename: 'categories:rename',
  categoriesSetPicture: 'categories:setPicture',
  categoriesReorder: 'categories:reorder',
  categoriesDelete: 'categories:delete',
  bookmarkletCode: 'bookmarklet:code',
  bookmarkletCopy: 'bookmarklet:copy',
} as const

export interface ApiError {
  readonly code: string
  readonly message: string
  readonly userMessage?: string
}

export type Result<Value> =
  | { readonly ok: true; readonly value: Value }
  | { readonly ok: false; readonly error: ApiError }

export type FileImportResult =
  | { readonly kind: 'imported'; readonly outcome: FileImportOutcome }
  | { readonly kind: 'cancelled' }

/** A recipe as the renderer sees it: the picture is an address it can show, never a path or file name. */
export type RecipeView = Omit<Recipe, 'image'> & { readonly imageUrl: string | null }

/** A recipe as a list shows it: no rows, the picture as an address. */
export type RecipeSummaryView = Omit<RecipeSummary, 'image'> & { readonly imageUrl: string | null }

/** A section as the renderer sees it: the picture is an address it can show, never a path or file name. */
export type CategoryView = Omit<Category, 'image'> & { readonly imageUrl: string | null }

export type CategorySummaryView = Omit<CategorySummary, 'image'> & { readonly imageUrl: string | null }

/** A search hit as the renderer sees it. */
export type RecipeSearchHitView = Omit<RecipeSearchHit, 'recipe'> & { readonly recipe: RecipeSummaryView }

export type StageFromFileResult = { readonly kind: 'staged' } & StagedPicture | { readonly kind: 'cancelled' }

export interface ImagesApi {
  stageFromFile(): Promise<Result<StageFromFileResult>>
}

export interface RecipesApi {
  list(filter?: RecipeFilter): Promise<Result<RecipeSummaryView[]>>
  search(query: string): Promise<Result<RecipeSearchHitView[]>>
  get(id: RecipeId): Promise<Result<RecipeView>>
  create(input: CreateRecipeInput): Promise<Result<RecipeView>>
  update(id: RecipeId, input: UpdateRecipeInput): Promise<Result<RecipeView>>
  delete(id: RecipeId): Promise<Result<null>>
  move(input: MoveRecipesInput): Promise<Result<null>>
  importFromClipboard(): Promise<Result<PasteImportResult>>
  importFromPdf(): Promise<Result<FileImportResult>>
  importFromPhotos(): Promise<Result<FileImportResult>>
}

export interface CategoriesApi {
  list(): Promise<Result<CategorySummaryView[]>>
  create(input: CreateCategoryRequest): Promise<Result<CategoryView>>
  rename(id: CategoryId, input: { readonly name: string }): Promise<Result<CategoryView>>
  setPicture(id: CategoryId, image: CategoryPictureInput): Promise<Result<CategoryView>>
  reorder(ids: readonly CategoryId[]): Promise<Result<null>>
  delete(id: CategoryId): Promise<Result<null>>
}

export interface BookmarkletApi {
  code(): Promise<Result<string>>
  copy(): Promise<Result<null>>
}

export interface Api {
  readonly recipes: RecipesApi
  readonly images: ImagesApi
  readonly categories: CategoriesApi
  readonly bookmarklet: BookmarkletApi
}
