import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import Database from 'better-sqlite3'
import type { Database as SqliteDatabase } from 'better-sqlite3'
import { applyPendingImport } from '../backup/applyPendingImport'
import { liveCookbookPaths, pendingImportPaths } from '../backup/cookbookPaths'
import type { CookbookExportSummary, CookbookImportSummary } from '../backup/cookbookPorts'
import { createCookbookExporter } from '../backup/exportCookbook'
import { createCookbookImporter } from '../backup/importCookbook'
import { openDatabase } from '../recipes/database/openDatabase'
import { parseImageId } from '../images/imageId'
import type { ImageId } from '../images/imageId'
import { imageFileName } from '../images/imageFiles'
import { createSingleFlight } from '../shared/singleFlight'
import type { SingleFlight } from '../shared/singleFlight'
import { createSqliteCookbookWriter, restoreSqliteCookbookFile } from '../backup/sqliteCookbookFile'
import { capturingLogger, makeTempDirectory, recipeInput, storeOn } from './fixtures'
import type { TempDirectory, TestStore } from './fixtures'
import { readImageFixture } from './imageSupport'

export const PHOTO_JPEG = readImageFixture('photo-like.jpg')
export const ROTATED_JPEG = readImageFixture('exif-rotated.jpg')
export const PNG_PICTURE = readImageFixture('clean.png')

/** A cookbook living in a real temporary user-data folder: the database file, its repositories and the stored pictures. */
export interface TestCookbook {
  readonly userData: string
  readonly directory: TempDirectory
  readonly store: TestStore
  readonly guard: SingleFlight
  addPicture(bytes: Uint8Array): ImageId
  putPicture(folder: 'stored' | 'staged', bytes: Uint8Array): ImageId
  export(target: string): Promise<CookbookExportSummary>
  import(source: string): Promise<CookbookImportSummary>
  close(): void
}

export function newUserData(): TempDirectory {
  const directory = makeTempDirectory()
  mkdirSync(join(directory.path, 'userData'))
  return directory
}

export function userDataOf(directory: TempDirectory): string {
  return join(directory.path, 'userData')
}

export function openCookbookIn(directory: TempDirectory): TestCookbook {
  const userData = userDataOf(directory)
  const live = liveCookbookPaths(userData)
  const db = openDatabase(live.database)
  const store = storeOn(db)
  const guard = createSingleFlight()
  const stagedFolder = join(live.images, 'staged')
  const folders = { stored: live.images, staged: stagedFolder }
  const putPicture = (folder: 'stored' | 'staged', bytes: Uint8Array): ImageId => {
    const id = parseImageId(randomUUID())
    mkdirSync(folders[folder], { recursive: true })
    writeFileSync(join(folders[folder], imageFileName(id)), bytes)
    return id
  }
  return {
    userData,
    directory,
    store,
    guard,
    addPicture: (bytes) => putPicture('stored', bytes),
    putPicture,
    export: createCookbookExporter({
      userData,
      guard,
      writeFile: createSqliteCookbookWriter({ db, storedImagesFolder: live.images }),
      newTemporaryName: () => randomUUID(),
    }),
    import: createCookbookImporter({ userData, guard, restore: restoreSqliteCookbookFile }),
    close: () => db.close(),
  }
}

export function openTempCookbook(): TestCookbook {
  return openCookbookIn(newUserData())
}

/** Categories, recipes with notes and ordered rows, and two pictures, one shared by two recipes. */
export function populate(cookbook: TestCookbook): { readonly pictureA: ImageId; readonly pictureB: ImageId } {
  const { store } = cookbook
  const pictureA = cookbook.addPicture(PHOTO_JPEG)
  const pictureB = cookbook.addPicture(ROTATED_JPEG)
  const mains = store.categoryId('Mains')
  const desserts = store.categoryId('Desserts & Baked Goods')
  store.recipes.create(
    recipeInput(mains, {
      title: 'Stew',
      notes: 'Better the next day.\nSecond line.',
      ingredients: ['beef', 'carrot', 'onion', 'stock'],
      instructions: ['Brown', 'Simmer', 'Serve'],
      image: { kind: 'set', imageId: pictureA },
    }),
  )
  store.recipes.create(recipeInput(desserts, { title: 'Tart', totalTime: '1 h', yield: '8', ingredients: [], instructions: ['Bake'], image: { kind: 'set', imageId: pictureB } }))
  store.recipes.create(recipeInput(mains, { title: 'Twin of stew', image: { kind: 'set', imageId: pictureA } }))
  store.recipes.create(recipeInput(desserts, { title: 'Plain toast "quoted" ünïcode', notes: '' }))
  const ids = store.categories.list().map((category) => category.id)
  store.categories.reorder([...ids].reverse())
  return { pictureA, pictureB }
}

/** Every file and folder under the root with a content hash, for before-and-after comparisons. */
export function snapshotTree(root: string): Map<string, string> {
  const entries = new Map<string, string>()
  const walk = (folder: string): void => {
    for (const name of readdirSync(folder).sort()) {
      const path = join(folder, name)
      const key = relative(root, path)
      if (statSync(path).isDirectory()) {
        entries.set(key, 'dir')
        walk(path)
      } else entries.set(key, createHash('sha256').update(readFileSync(path)).digest('hex'))
    }
  }
  walk(root)
  return entries
}

export function sha256Of(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex')
}

/** Exports the cookbook to <name>.cookbook in a folder outside userData and returns that path. */
export async function exportedFile(cookbook: TestCookbook, name = 'export.cookbook'): Promise<string> {
  const target = join(cookbook.directory.path, name)
  await cookbook.export(target)
  return target
}

/** Opens an export file for editing, hands it to the change, and closes it. */
export function editExportFile(path: string, change: (file: SqliteDatabase) => void): void {
  const file = new Database(path)
  try {
    change(file)
  } finally {
    file.close()
  }
}

export interface ReopenedCookbook {
  readonly store: TestStore
  close(): void
}

/** Applies the pending import into a user-data folder and reopens the resulting database. */
export async function applyAndReopen(userData: string): Promise<ReopenedCookbook> {
  await applyPendingImport({ userData, now: () => new Date('2026-03-04T05:06:07.089Z'), logger: capturingLogger() })
  const db = openDatabase(liveCookbookPaths(userData).database)
  return { store: storeOn(db), close: () => db.close() }
}

export function pendingFolderOf(userData: string): string {
  return pendingImportPaths(userData).folder
}
