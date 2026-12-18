import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import type { Database as SqliteDatabase } from 'better-sqlite3'
import { z } from 'zod'
import type { CookbookExportSummary, CookbookFileRestorer, CookbookFileWriter, CookbookImportSummary } from './cookbookPorts'
import { guardDatabase } from '../recipes'
import { openDatabase } from '../recipes'
import { recipeOfRows } from '../recipes'
import type { RecipeRow } from '../recipes'
import { categoryNameSchema, sectionColorSchema } from '../recipes'
import { categoryIdSchema } from '../recipes'
import type { SectionColor } from '../recipes'
import type { ImageId } from '../images'
import { parseCreateRecipeInput } from '../recipes'
import type { Recipe } from '../recipes'
import { AppError } from '../errors/appError'
import { ERRORS } from '../errors/catalogue'
import { readImageHeader } from '../images'
import { imageFileName, imageIdOfFileName } from '../images'
import { STORED_IMAGE_LIMITS } from '../images'
import { flushFile, writeFileDurably } from './durableFile'

const FORMAT_NAME = 'cookbook-export'
const FORMAT_VERSION = 1

const EXPORT_SCHEMA = `
  CREATE TABLE cookbook_export (format TEXT NOT NULL, version INTEGER NOT NULL);
  CREATE TABLE categories (id INTEGER PRIMARY KEY, name TEXT NOT NULL, position INTEGER NOT NULL, color TEXT NOT NULL, image_file TEXT NULL);
  CREATE TABLE recipes (
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    category_id INTEGER NOT NULL,
    layout TEXT NOT NULL,
    total_time TEXT NOT NULL,
    yield TEXT NOT NULL,
    notes TEXT NOT NULL,
    image_file TEXT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE ingredients (recipe_id INTEGER NOT NULL, position INTEGER NOT NULL, text TEXT NOT NULL, PRIMARY KEY (recipe_id, position));
  CREATE TABLE instructions (recipe_id INTEGER NOT NULL, position INTEGER NOT NULL, text TEXT NOT NULL, PRIMARY KEY (recipe_id, position));
  CREATE TABLE pictures (name TEXT PRIMARY KEY, bytes BLOB NOT NULL);
`

const RECIPE_COLUMNS = 'id, title, category_id, layout, total_time, yield, notes, image_file, created_at, updated_at'

type ChildTable = 'ingredients' | 'instructions'
const CHILD_TABLES: readonly ChildTable[] = ['ingredients', 'instructions']

interface CategoryRow {
  readonly id: number
  readonly name: string
  readonly position: number
  readonly color: string
  readonly image_file: string | null
}

interface ChildRow {
  readonly recipe_id: number
  readonly position: number
  readonly text: string
}

function isMissingFile(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT'
}

function readStoredPicture(storedImagesFolder: string, imageFile: string): Buffer | null {
  const id = imageIdOfFileName(imageFile)
  if (id === null) return null
  try {
    return readFileSync(join(storedImagesFolder, imageFileName(id)))
  } catch (error: unknown) {
    if (isMissingFile(error)) return null
    throw error
  }
}

export interface SqliteCookbookWriterOptions {
  readonly db: SqliteDatabase
  readonly storedImagesFolder: string
}

/** Writes the live rows and the pictures they reference into a fresh export file, in one synchronous pass so no app write can interleave. */
export function createSqliteCookbookWriter(options: SqliteCookbookWriterOptions): CookbookFileWriter {
  const { db, storedImagesFolder } = options
  return (targetPath) =>
    guardDatabase(() => {
      const file = new Database(targetPath)
      try {
        file.exec(EXPORT_SCHEMA)
        return file.transaction((): CookbookExportSummary => copyLiveCookbook(db, file, storedImagesFolder))()
      } finally {
        file.close()
      }
    })
}

function copyLiveCookbook(db: SqliteDatabase, file: SqliteDatabase, storedImagesFolder: string): CookbookExportSummary {
  file.prepare<[string, number]>('INSERT INTO cookbook_export (format, version) VALUES (?, ?)').run(FORMAT_NAME, FORMAT_VERSION)

  const insertPicture = file.prepare<[string, Buffer]>('INSERT OR IGNORE INTO pictures (name, bytes) VALUES (?, ?)')
  const pictureNames = new Set<string>()
  let missingPictures = 0
  /** The file name to record for a stored picture: null when it has none or its bytes are gone. */
  const copyPicture = (imageFile: string | null): string | null => {
    if (imageFile === null) return null
    const bytes = readStoredPicture(storedImagesFolder, imageFile)
    if (bytes === null) {
      missingPictures += 1
      return null
    }
    insertPicture.run(imageFile, bytes)
    pictureNames.add(imageFile)
    return imageFile
  }

  const insertCategory = file.prepare<[number, string, number, string, string | null]>(
    'INSERT INTO categories (id, name, position, color, image_file) VALUES (?, ?, ?, ?, ?)',
  )
  for (const row of db.prepare<[], CategoryRow>('SELECT id, name, position, color, image_file FROM categories ORDER BY position, id').all()) {
    insertCategory.run(row.id, row.name, row.position, row.color, copyPicture(row.image_file))
  }

  const insertRecipe = file.prepare<[number, string, number, string, string, string, string, string | null, string, string]>(
    `INSERT INTO recipes (${RECIPE_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
  let recipes = 0
  for (const row of db.prepare<[], RecipeRow>(`SELECT ${RECIPE_COLUMNS} FROM recipes ORDER BY id`).all()) {
    insertRecipe.run(row.id, row.title, row.category_id, row.layout, row.total_time, row.yield, row.notes, copyPicture(row.image_file), row.created_at, row.updated_at)
    recipes += 1
  }

  for (const table of CHILD_TABLES) {
    const insertChild = file.prepare<[number, number, string]>(`INSERT INTO ${table} (recipe_id, position, text) VALUES (?, ?, ?)`)
    for (const row of db.prepare<[], ChildRow>(`SELECT recipe_id, position, text FROM ${table} ORDER BY recipe_id, position`).all()) {
      insertChild.run(row.recipe_id, row.position, row.text)
    }
  }
  return { recipes, pictures: pictureNames.size, missingPictures }
}

function notACookbook(reason: string): AppError {
  return new AppError(ERRORS.COOKBOOK_FILE_INVALID, { cause: { reason } })
}

/** Runs a read of the untrusted file; an SQLite or schema failure means the file is not a cookbook export. */
function fromSource<Value>(read: () => Value): Value {
  try {
    return read()
  } catch (error: unknown) {
    if (error instanceof Database.SqliteError) throw notACookbook(error.code)
    if (error instanceof z.ZodError) throw notACookbook('schema')
    throw error
  }
}

interface ValidatedCategory {
  readonly id: z.infer<typeof categoryIdSchema>
  readonly name: z.infer<typeof categoryNameSchema>
  readonly color: SectionColor
  readonly image: ImageId | null
}

interface ValidatedCookbook {
  readonly categories: readonly ValidatedCategory[]
  readonly recipes: readonly Recipe[]
  readonly invalidPictureNames: number
}

function childTexts(source: SqliteDatabase, table: ChildTable): Map<number, string[]> {
  const texts = new Map<number, string[]>()
  for (const row of source.prepare<[], ChildRow>(`SELECT recipe_id, position, text FROM ${table} ORDER BY recipe_id, position`).all()) {
    const existing = texts.get(row.recipe_id)
    if (existing === undefined) texts.set(row.recipe_id, [row.text])
    else existing.push(row.text)
  }
  return texts
}

function readValidatedCookbook(source: SqliteDatabase): ValidatedCookbook {
  if (source.pragma('quick_check', { simple: true }) !== 'ok') throw notACookbook('quick_check')
  const markers = source.prepare<[], { format: string }>('SELECT format FROM cookbook_export').all()
  if (markers.length !== 1 || markers[0]?.format !== FORMAT_NAME) throw notACookbook('marker')
  source.prepare('SELECT name FROM pictures LIMIT 1').get()

  let invalidPictureNames = 0
  const categories = source
    .prepare<[], CategoryRow>('SELECT id, name, position, color, image_file FROM categories ORDER BY position, id')
    .all()
    .map((row): ValidatedCategory => {
      const image = row.image_file === null ? null : imageIdOfFileName(row.image_file)
      if (row.image_file !== null && image === null) invalidPictureNames += 1
      return { id: categoryIdSchema.parse(row.id), name: categoryNameSchema.parse(row.name), color: sectionColorSchema.parse(row.color), image }
    })
  if (categories.length === 0) throw notACookbook('no categories')

  const ingredients = childTexts(source, 'ingredients')
  const instructions = childTexts(source, 'instructions')
  const recipes = source
    .prepare<[], RecipeRow>(`SELECT ${RECIPE_COLUMNS} FROM recipes ORDER BY id`)
    .all()
    .map((row) => {
      const recipe = recipeOfRows(row, ingredients.get(row.id) ?? [], instructions.get(row.id) ?? [])
      parseCreateRecipeInput({ ...recipe, image: { kind: 'none' } })
      if (row.image_file !== null && recipe.image === null) invalidPictureNames += 1
      return recipe
    })
  return { categories, recipes, invalidPictureNames }
}

function isJpeg(bytes: Uint8Array): boolean {
  const header = readImageHeader(bytes)
  return header.kind === 'image' && header.format === 'jpeg'
}

/** The picture's bytes when the file holds a JPEG within the size limit for that name, otherwise null. */
function readSuppliedPicture(source: SqliteDatabase, id: ImageId): Buffer | null {
  const found = fromSource(() =>
    source
      .prepare<[string, number], { bytes: Buffer }>('SELECT bytes FROM pictures WHERE name = ? AND typeof(bytes) = \'blob\' AND length(bytes) <= ?')
      .get(imageFileName(id), STORED_IMAGE_LIMITS.maxBytes),
  )
  return found !== undefined && isJpeg(found.bytes) ? found.bytes : null
}

function insertCookbook(database: SqliteDatabase, source: SqliteDatabase, cookbook: ValidatedCookbook, imagesFolder: string): CookbookImportSummary {
  const writtenPictures = new Set<ImageId>()
  let droppedPictures = cookbook.invalidPictureNames
  /** The file name to store for a picture: null when the file does not supply it validly. */
  const restorePicture = (image: ImageId | null): string | null => {
    if (image === null) return null
    if (!writtenPictures.has(image)) {
      const bytes = readSuppliedPicture(source, image)
      if (bytes === null) {
        droppedPictures += 1
        return null
      }
      writeFileDurably(join(imagesFolder, imageFileName(image)), bytes)
      writtenPictures.add(image)
    }
    return imageFileName(image)
  }

  database.prepare('DELETE FROM categories').run()
  const insertCategory = database.prepare<[number, string, number, string, string | null]>(
    'INSERT INTO categories (id, name, position, color, image_file) VALUES (?, ?, ?, ?, ?)',
  )
  cookbook.categories.forEach((category, position) => insertCategory.run(category.id, category.name, position, category.color, restorePicture(category.image)))

  const insertRecipe = database.prepare<[number, string, number, string, string, string, string, string | null, string, string]>(
    `INSERT INTO recipes (${RECIPE_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
  const insertIngredient = database.prepare<[number, number, string]>('INSERT INTO ingredients (recipe_id, position, text) VALUES (?, ?, ?)')
  const insertInstruction = database.prepare<[number, number, string]>('INSERT INTO instructions (recipe_id, position, text) VALUES (?, ?, ?)')
  for (const recipe of cookbook.recipes) {
    insertRecipe.run(recipe.id, recipe.title, recipe.categoryId, recipe.layout, recipe.totalTime, recipe.yield, recipe.notes, restorePicture(recipe.image), recipe.createdAt, recipe.updatedAt)
    recipe.ingredients.forEach((text, position) => insertIngredient.run(recipe.id, position, text))
    recipe.instructions.forEach((text, position) => insertInstruction.run(recipe.id, position, text))
  }
  return { recipes: cookbook.recipes.length, pictures: writtenPictures.size, droppedPictures }
}

function isConstraintFailure(error: unknown): boolean {
  return error instanceof Database.SqliteError && error.code.startsWith('SQLITE_CONSTRAINT')
}

/**
 * Reads an export file read-only and validates every row before anything is built, then inserts the rows into a brand-new
 * database made by openDatabase. A picture the file does not supply validly is dropped from its recipe, never an error.
 */
export const restoreSqliteCookbookFile: CookbookFileRestorer = ({ sourcePath, databasePath, imagesFolder }) => {
  const source = fromSource(() => new Database(sourcePath, { readonly: true, fileMustExist: true }))
  try {
    const cookbook = fromSource(() => readValidatedCookbook(source))
    const database = openDatabase(databasePath)
    try {
      return database.transaction(() => insertCookbook(database, source, cookbook, imagesFolder))()
    } catch (error: unknown) {
      if (isConstraintFailure(error)) throw notACookbook('constraint')
      throw error
    } finally {
      database.close()
      flushFile(databasePath)
    }
  } finally {
    source.close()
  }
}
