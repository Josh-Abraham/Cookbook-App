import type { FileImportOutcome, PasteImportResult } from '../domain/importOutcome'
import type { CategoryId, RecipeId } from '../domain/ids'
import type { CategorySummary } from '../domain/category'
import type { Category, CreateRecipeInput, Recipe, RecipeSummary, UpdateRecipeInput } from '../domain/recipe'
import type { MoveRecipesInput, RecipeFilter } from '../domain/recipeListing'
import type { StagedPicture } from '../domain/importOutcome'

export const CHANNELS = {
  recipesList: 'recipes:list',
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

export type StageFromFileResult = { readonly kind: 'staged' } & StagedPicture | { readonly kind: 'cancelled' }

export interface ImagesApi {
  stageFromFile(): Promise<Result<StageFromFileResult>>
}

export interface RecipesApi {
  list(filter?: RecipeFilter): Promise<Result<RecipeSummaryView[]>>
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
  list(): Promise<Result<CategorySummary[]>>
  create(input: { readonly name: string }): Promise<Result<Category>>
  rename(id: CategoryId, input: { readonly name: string }): Promise<Result<Category>>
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
