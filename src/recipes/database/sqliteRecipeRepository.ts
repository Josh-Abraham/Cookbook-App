import type { Database } from 'better-sqlite3'
import { fold } from '../fold'
import { parseCategoryId, parseRecipeId } from '../ids'
import type { CategoryId, RecipeId } from '../ids'
import type { ImageId } from '../../images'
import { recipeLayoutSchema, recipeSchema } from '../recipe'
import type { ImageChange, NewRecipe, Recipe, RecipeEdit, RecipeFields, RecipeSummary } from '../recipe'
import type { RecipeFilter, RecipeSearchHit } from '../recipeListing'
import type { RecipeRepository, UpdatedRecipe } from '../repository'
import { AppError } from '../../errors/appError'
import { ERRORS } from '../../errors/catalogue'
import { imageFileName } from '../../images'
import { guardDatabase } from './guard'
import { imageOfColumn } from './imageColumn'

export interface RecipeRow {
  readonly id: number
  readonly title: string
  readonly category_id: number
  readonly layout: string
  readonly total_time: string
  readonly yield: string
  readonly notes: string
  readonly image_file: string | null
  readonly created_at: string
  readonly updated_at: string
}

type SummaryRow = Pick<RecipeRow, 'id' | 'title' | 'category_id' | 'layout' | 'total_time' | 'yield' | 'image_file' | 'updated_at'>

type ChildTable = 'ingredients' | 'instructions'

const LIKE_ESCAPE = '\\'

function containsPattern(query: string): string {
  const escaped = fold(query).replace(/[\\%_]/g, (character) => `${LIKE_ESCAPE}${character}`)
  return `%${escaped}%`
}

const SUMMARY_COLUMNS = 'id, title, category_id, layout, total_time, yield, image_file, updated_at'

const containsText = (column: string): string => `fold(${column}) LIKE @pattern ESCAPE '${LIKE_ESCAPE}'`

const FIRST_MATCHING_INGREDIENT = `(SELECT text FROM ingredients WHERE recipe_id = recipes.id AND ${containsText('text')} ORDER BY position LIMIT 1)`

const SEARCH_SQL = `SELECT recipes.id, recipes.title, recipes.category_id, recipes.layout, recipes.total_time, recipes.yield, recipes.image_file, recipes.updated_at,
    CASE
      WHEN ${containsText('recipes.title')} THEN 'title'
      WHEN ${FIRST_MATCHING_INGREDIENT} IS NOT NULL THEN 'ingredient'
      WHEN EXISTS (SELECT 1 FROM instructions WHERE recipe_id = recipes.id AND ${containsText('text')}) THEN 'method'
      WHEN ${containsText('recipes.notes')} THEN 'notes'
    END AS match_kind,
    ${FIRST_MATCHING_INGREDIENT} AS ingredient_text
  FROM recipes JOIN categories ON categories.id = recipes.category_id
  WHERE match_kind IS NOT NULL
  ORDER BY categories.position, recipes.title COLLATE NOCASE, recipes.id`

type SearchRow = SummaryRow & { readonly match_kind: 'title' | 'ingredient' | 'method' | 'notes'; readonly ingredient_text: string | null }

export interface SqliteRecipeRepositoryOptions {
  readonly db: Database
  readonly now: () => Date
}

/** Builds the validated Recipe from its stored row and child rows. */
export function recipeOfRows(row: RecipeRow, ingredients: readonly string[], instructions: readonly string[]): Recipe {
  return recipeSchema.parse({
    id: row.id,
    title: row.title,
    categoryId: row.category_id,
    layout: row.layout,
    totalTime: row.total_time,
    yield: row.yield,
    ingredients,
    instructions,
    notes: row.notes,
    image: imageOfColumn(row.image_file),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  })
}

export function createSqliteRecipeRepository(options: SqliteRecipeRepositoryOptions): RecipeRepository {
  const { db, now } = options

  const toSummary = (row: SummaryRow): RecipeSummary => ({
    id: parseRecipeId(row.id),
    title: row.title,
    categoryId: parseCategoryId(row.category_id),
    layout: recipeLayoutSchema.parse(row.layout),
    image: imageOfColumn(row.image_file),
    totalTime: row.total_time,
    yield: row.yield,
    updatedAt: row.updated_at,
  })

  const readRecipe = (id: RecipeId): Recipe => {
    const row = db.prepare<[number], RecipeRow>('SELECT * FROM recipes WHERE id = ?').get(id)
    if (row === undefined) throw new AppError(ERRORS.RECIPE_NOT_FOUND, { params: { id } })
    const texts = (table: ChildTable): string[] =>
      db
        .prepare<[number], { text: string }>(`SELECT text FROM ${table} WHERE recipe_id = ? ORDER BY position`)
        .all(id)
        .map((child) => child.text)
    return recipeOfRows(row, texts('ingredients'), texts('instructions'))
  }

  const requireCategory = (categoryId: CategoryId): void => {
    const found = db.prepare<[number], { id: number }>('SELECT id FROM categories WHERE id = ?').get(categoryId)
    if (found === undefined) throw new AppError(ERRORS.CATEGORY_NOT_FOUND, { params: { id: categoryId } })
  }

  const replaceChildRows = (table: ChildTable, id: RecipeId, texts: readonly string[]): void => {
    db.prepare<[number]>(`DELETE FROM ${table} WHERE recipe_id = ?`).run(id)
    const insert = db.prepare<[number, number, string]>(
      `INSERT INTO ${table} (recipe_id, position, text) VALUES (?, ?, ?)`,
    )
    texts.forEach((text, position) => insert.run(id, position, text))
  }

  const replaceChildren = (id: RecipeId, input: RecipeFields): void => {
    replaceChildRows('ingredients', id, input.ingredients)
    replaceChildRows('instructions', id, input.instructions)
  }

  const imageFileOf = (image: NewRecipe['image']): string | null => (image.kind === 'set' ? imageFileName(image.imageId) : null)

  const previousImageOf = (id: RecipeId): ImageId | null => {
    const row = db.prepare<[number], { image_file: string | null }>('SELECT image_file FROM recipes WHERE id = ?').get(id)
    if (row === undefined) throw new AppError(ERRORS.RECIPE_NOT_FOUND, { params: { id } })
    return imageOfColumn(row.image_file)
  }

  const applyImageChange = (id: RecipeId, change: ImageChange): void => {
    if (change.kind === 'keep') return
    db.prepare<[string | null, number]>('UPDATE recipes SET image_file = ? WHERE id = ?').run(imageFileOf(change), id)
  }

  const saveCreate = db.transaction((input: NewRecipe): Recipe => {
    requireCategory(input.categoryId)
    const timestamp = now().toISOString()
    const result = db
      .prepare<[string, number, string, string, string, string, string | null, string, string]>(
        `INSERT INTO recipes (title, category_id, layout, total_time, yield, notes, image_file, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(input.title, input.categoryId, input.layout, input.totalTime, input.yield, input.notes, imageFileOf(input.image), timestamp, timestamp)
    const id = parseRecipeId(Number(result.lastInsertRowid))
    replaceChildren(id, input)
    return readRecipe(id)
  })

  const saveUpdate = db.transaction((id: RecipeId, input: RecipeEdit): UpdatedRecipe => {
    const previousImage = previousImageOf(id)
    requireCategory(input.categoryId)
    const result = db
      .prepare<[string, number, string, string, string, string, string, number]>(
        `UPDATE recipes SET title = ?, category_id = ?, layout = ?, total_time = ?, yield = ?, notes = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(input.title, input.categoryId, input.layout, input.totalTime, input.yield, input.notes, now().toISOString(), id)
    if (result.changes === 0) throw new AppError(ERRORS.RECIPE_NOT_FOUND, { params: { id } })
    applyImageChange(id, input.image)
    replaceChildren(id, input)
    return { recipe: readRecipe(id), previousImage }
  })

  const deleteRecipe = db.transaction((id: RecipeId): ImageId | null => {
    const previousImage = previousImageOf(id)
    db.prepare<[number]>('DELETE FROM recipes WHERE id = ?').run(id)
    return previousImage
  })

  const moveRecipes = db.transaction((ids: readonly RecipeId[], categoryId: CategoryId): void => {
    requireCategory(categoryId)
    const move = db.prepare<[number, string, number]>('UPDATE recipes SET category_id = ?, updated_at = ? WHERE id = ?')
    const timestamp = now().toISOString()
    for (const id of new Set(ids)) {
      if (move.run(categoryId, timestamp, id).changes === 0) throw new AppError(ERRORS.RECIPE_NOT_FOUND, { params: { id } })
    }
  })

  const listSummaries = (filter: RecipeFilter): RecipeSummary[] => {
    const conditions: string[] = []
    const parameters: { categoryId?: number } = {}
    if (filter.categoryId !== undefined) {
      conditions.push('category_id = @categoryId')
      parameters.categoryId = filter.categoryId
    }
    const where = conditions.length === 0 ? '' : `WHERE ${conditions.join(' AND ')}`
    return db
      .prepare<typeof parameters, SummaryRow>(`SELECT ${SUMMARY_COLUMNS} FROM recipes ${where} ORDER BY title COLLATE NOCASE, id`)
      .all(parameters)
      .map(toSummary)
  }

  const searchRecipes = (query: string): RecipeSearchHit[] => {
    const text = query.trim()
    if (text === '') return []
    return db
      .prepare<{ pattern: string }, SearchRow>(SEARCH_SQL)
      .all({ pattern: containsPattern(text) })
      .map((row): RecipeSearchHit => {
        const recipe = toSummary(row)
        if (row.match_kind === 'ingredient') return { recipe, match: { kind: 'ingredient', text: row.ingredient_text ?? '' } }
        return { recipe, match: { kind: row.match_kind } }
      })
  }

  return {
    search: (query) => guardDatabase(() => searchRecipes(query)),
    list: (filter = {}) => guardDatabase(() => listSummaries(filter)),
    move: (ids, categoryId) => guardDatabase(() => moveRecipes(ids, categoryId)),
    get: (id) => guardDatabase(() => readRecipe(id)),
    create: (input) => guardDatabase(() => saveCreate(input)),
    update: (id, input) => guardDatabase(() => saveUpdate(id, input)),
    delete: (id) => guardDatabase(() => deleteRecipe(id)),
  }
}
