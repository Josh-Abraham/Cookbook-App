import { chmodSync, readFileSync, readdirSync, statSync, truncateSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { liveCookbookPaths, pendingImportPaths } from './cookbookPaths'
import { openDatabase } from '../recipes/database/openDatabase'
import { AppError } from '../errors/appError'
import { imageFileName } from '../images/imageFiles'
import { STORED_IMAGE_LIMITS } from '../images'
import { PHOTO_JPEG, PNG_PICTURE, editExportFile, exportedFile, openTempCookbook, populate, sha256Of, snapshotTree } from '../testSupport/cookbookSupport'
import type { TestCookbook } from '../testSupport/cookbookSupport'
import { recipeInput, storeOn } from '../testSupport/fixtures'

let cookbook: TestCookbook

beforeEach(() => {
  cookbook = openTempCookbook()
})
afterEach(() => {
  cookbook.close()
  cookbook.directory.remove()
})

async function expectRejected(source: string): Promise<void> {
  const keep = join(cookbook.userData, 'before-import', 'earlier', 'keep.txt')
  mkdirSync(join(cookbook.userData, 'before-import', 'earlier'), { recursive: true })
  writeFileSync(keep, 'earlier safety copy')
  const before = snapshotTree(cookbook.directory.path)
  const modified = statSync(source).mtimeMs
  await expect(cookbook.import(source)).rejects.toMatchObject({ code: 'COOKBOOK_FILE_INVALID', userMessage: "That file isn't a cookbook export." })
  expect(snapshotTree(cookbook.directory.path)).toEqual(before)
  expect(statSync(source).mtimeMs).toBe(modified)
}

describe('files that are not cookbook exports', () => {
  it('rejects a text file', async () => {
    const source = join(cookbook.directory.path, 'text.cookbook')
    writeFileSync(source, 'hello, this is not sqlite at all, but it is longer than a sqlite header would need')
    await expectRejected(source)
  })

  it('rejects an empty file', async () => {
    const source = join(cookbook.directory.path, 'empty.cookbook')
    writeFileSync(source, '')
    await expectRejected(source)
  })

  it('rejects a file that does not exist and creates nothing', async () => {
    const before = snapshotTree(cookbook.directory.path)
    await expect(cookbook.import(join(cookbook.directory.path, 'nothing-here.cookbook'))).rejects.toMatchObject({ code: 'COOKBOOK_FILE_INVALID' })
    expect(snapshotTree(cookbook.directory.path)).toEqual(before)
  })

  it('rejects a folder', async () => {
    const source = join(cookbook.directory.path, 'folder.cookbook')
    mkdirSync(source)
    await expect(cookbook.import(source)).rejects.toMatchObject({ code: 'COOKBOOK_FILE_INVALID' })
    expect(readdirSync(cookbook.userData)).not.toContain('pending-import')
  })

  it('rejects an SQLite file without the marker table, such as a live cookbook database', async () => {
    cookbook.store.recipes.create(recipeInput(cookbook.store.categoryId('Mains')))
    await expectRejected(liveCookbookPaths(cookbook.userData).database)
  })

  it('rejects a marker with another format name', async () => {
    const source = await exportedFile(cookbook)
    editExportFile(source, (file) => file.exec("UPDATE cookbook_export SET format = 'something-else'"))
    await expectRejected(source)
  })

  it('rejects a marker table with no row', async () => {
    const source = await exportedFile(cookbook)
    editExportFile(source, (file) => file.exec('DELETE FROM cookbook_export'))
    await expectRejected(source)
  })

  it('rejects a marker table with two rows', async () => {
    const source = await exportedFile(cookbook)
    editExportFile(source, (file) => file.exec("INSERT INTO cookbook_export (format, version) VALUES ('cookbook-export', 1)"))
    await expectRejected(source)
  })

  it.each(['cookbook_export', 'categories', 'recipes', 'ingredients', 'instructions', 'pictures'])('rejects a file missing the %s table', async (table) => {
    populate(cookbook)
    const source = await exportedFile(cookbook)
    editExportFile(source, (file) => file.exec(`DROP TABLE ${table}`))
    await expectRejected(source)
  })

  it.each([
    ['recipes', 'notes'],
    ['recipes', 'image_file'],
    ['recipes', 'title'],
    ['categories', 'position'],
    ['ingredients', 'text'],
    ['pictures', 'bytes'],
  ])('rejects a file whose %s table lacks the %s column', async (table, column) => {
    populate(cookbook)
    const source = await exportedFile(cookbook)
    editExportFile(source, (file) => {
      if (table === 'ingredients' || table === 'pictures') file.exec(`DROP TABLE ${table}; CREATE TABLE ${table} (recipe_id INTEGER, position INTEGER, name TEXT)`)
      else file.exec(`ALTER TABLE ${table} DROP COLUMN ${column}`)
    })
    await expectRejected(source)
  })

  it('rejects a damaged file', async () => {
    populate(cookbook)
    const source = await exportedFile(cookbook)
    const bytes = readFileSync(source)
    for (let offset = 4096; offset < bytes.length; offset += 7) bytes[offset] = 0xa5
    writeFileSync(source, bytes)
    await expectRejected(source)
  })

  it('rejects a truncated file', async () => {
    populate(cookbook)
    const source = await exportedFile(cookbook)
    truncateSync(source, 5000)
    await expectRejected(source)
  })

  it('rejects an export with no categories', async () => {
    const source = await exportedFile(cookbook)
    editExportFile(source, (file) => file.exec('DELETE FROM recipes; DELETE FROM ingredients; DELETE FROM instructions; DELETE FROM categories'))
    await expectRejected(source)
  })
})

describe('rows that fail validation', () => {
  async function rejectAfter(change: string): Promise<void> {
    populate(cookbook)
    const source = await exportedFile(cookbook)
    editExportFile(source, (file) => file.exec(change))
    await expectRejected(source)
  }

  it('rejects an empty recipe title', () => rejectAfter("UPDATE recipes SET title = '' WHERE id = 4"))
  it('rejects a recipe title stored as a BLOB', () => rejectAfter("UPDATE recipes SET title = x'00ff10' WHERE id = 4"))
  it('rejects a recipe note stored as a BLOB', () => rejectAfter("UPDATE recipes SET notes = x'00ff10' WHERE id = 4"))
  it('rejects an ingredient stored as a BLOB', () => rejectAfter("UPDATE ingredients SET text = x'00ff10' WHERE recipe_id = 1 AND position = 0"))
  it('rejects a recipe pointing at a category the file does not hold', () => rejectAfter('UPDATE recipes SET category_id = 9999 WHERE id = 4'))
  it('rejects a recipe with a negative id', () => rejectAfter('UPDATE recipes SET id = -5 WHERE id = 4'))
  it('rejects a category with id zero', () => rejectAfter('UPDATE categories SET id = 0 WHERE name = \'Sides\''))
  it('rejects a blank category name', () => rejectAfter("UPDATE categories SET name = '   ' WHERE name = 'Sides'"))
  it('rejects a category name longer than the limit', () => rejectAfter(`UPDATE categories SET name = '${'n'.repeat(61)}' WHERE name = 'Sides'`))
  it('rejects two categories with the same name', () => rejectAfter("UPDATE categories SET name = 'Mains' WHERE name = 'Sides'"))
  it('rejects two categories whose names differ only in case', () => rejectAfter("UPDATE categories SET name = 'mAINS' WHERE name = 'Sides'"))
  it('rejects two categories whose names differ only in spacing', () => rejectAfter("UPDATE categories SET name = ' Mains ' WHERE name = 'Sides'"))
})

describe('pictures in the file', () => {

  async function sourceWithOnePicture(): Promise<string> {
    const id = cookbook.addPicture(PHOTO_JPEG)
    cookbook.store.recipes.create(recipeInput(cookbook.store.categoryId('Mains'), { title: 'With picture', image: { kind: 'set', imageId: id } }))
    return exportedFile(cookbook)
  }

  function pendingRecipes() {
    const pending = pendingImportPaths(cookbook.userData)
    const db = openDatabase(pending.database)
    try {
      return { recipes: storeOn(db).recipes.list(), files: readdirSync(pending.images) }
    } finally {
      db.close()
    }
  }

  async function expectDropped(source: string, dropped: number): Promise<void> {
    const summary = await cookbook.import(source)
    expect(summary).toEqual({ recipes: 1, pictures: 0, droppedPictures: dropped })
    const { recipes, files } = pendingRecipes()
    expect(recipes.map((recipe) => recipe.image)).toEqual([null])
    expect(files).toEqual([])
  }

  it('keeps a valid JPEG for its recipe under the store file name', async () => {
    const source = await sourceWithOnePicture()
    expect(await cookbook.import(source)).toEqual({ recipes: 1, pictures: 1, droppedPictures: 0 })
    const { recipes, files } = pendingRecipes()
    const image = recipes[0]?.image
    if (image === null || image === undefined) throw new Error('expected the recipe to keep its picture')
    expect(files).toEqual([imageFileName(image)])
  })

  it('drops a picture with a path-like name and writes nothing outside the pictures folder', async () => {
    const source = await sourceWithOnePicture()
    editExportFile(source, (file) => {
      file.exec("UPDATE recipes SET image_file = '../x.jpg'; UPDATE pictures SET name = '../x.jpg'")
    })
    await expectDropped(source, 1)
    expect(snapshotTree(cookbook.directory.path).has('x.jpg')).toBe(false)
    expect(snapshotTree(cookbook.userData).has('pending-import/x.jpg')).toBe(false)
    expect(snapshotTree(cookbook.userData).has('x.jpg')).toBe(false)
  })

  it('drops a picture with a name that is not a lowercase v4 id', async () => {
    const source = await sourceWithOnePicture()
    editExportFile(source, (file) => file.exec("UPDATE recipes SET image_file = 'cover.jpg'; UPDATE pictures SET name = 'cover.jpg'"))
    await expectDropped(source, 1)
  })

  it('drops a picture that is a PNG', async () => {
    const source = await sourceWithOnePicture()
    editExportFile(source, (file) => file.prepare('UPDATE pictures SET bytes = ?').run(Buffer.from(PNG_PICTURE)))
    await expectDropped(source, 1)
  })

  it('drops a picture that is not an image at all', async () => {
    const source = await sourceWithOnePicture()
    editExportFile(source, (file) => file.prepare('UPDATE pictures SET bytes = ?').run(Buffer.from('plain text')))
    await expectDropped(source, 1)
  })

  it('drops or rejects a picture stored as text, never failing with a non-catalogue error', async () => {
    const source = await sourceWithOnePicture()
    editExportFile(source, (file) => file.prepare('UPDATE pictures SET bytes = ?').run('plain text'))
    const outcome = await cookbook.import(source).then(
      (summary) => summary,
      (error: unknown) => error,
    )
    if (outcome instanceof AppError) expect(outcome.code).toBe('COOKBOOK_FILE_INVALID')
    else expect(outcome).toEqual({ recipes: 1, pictures: 0, droppedPictures: 1 })
  })

  it('drops a picture one byte over the size limit', async () => {
    const source = await sourceWithOnePicture()
    const padded = Buffer.concat([PHOTO_JPEG, Buffer.alloc(STORED_IMAGE_LIMITS.maxBytes + 1 - PHOTO_JPEG.length)])
    editExportFile(source, (file) => file.prepare('UPDATE pictures SET bytes = ?').run(padded))
    await expectDropped(source, 1)
  })

  it('keeps a picture exactly at the size limit', async () => {
    const source = await sourceWithOnePicture()
    const padded = Buffer.concat([PHOTO_JPEG, Buffer.alloc(STORED_IMAGE_LIMITS.maxBytes - PHOTO_JPEG.length)])
    editExportFile(source, (file) => file.prepare('UPDATE pictures SET bytes = ?').run(padded))
    expect(await cookbook.import(source)).toEqual({ recipes: 1, pictures: 1, droppedPictures: 0 })
  })

  it('drops a picture a recipe references that the pictures table does not hold', async () => {
    const source = await sourceWithOnePicture()
    editExportFile(source, (file) => file.exec('DELETE FROM pictures'))
    await expectDropped(source, 1)
  })

  it('counts one dropped picture per recipe when two recipes share an invalid picture', async () => {
    const id = cookbook.addPicture(PHOTO_JPEG)
    for (const title of ['One', 'Two']) {
      cookbook.store.recipes.create(recipeInput(cookbook.store.categoryId('Mains'), { title, image: { kind: 'set', imageId: id } }))
    }
    const source = await exportedFile(cookbook)
    editExportFile(source, (file) => file.prepare('UPDATE pictures SET bytes = ?').run(Buffer.from('nope')))
    expect(await cookbook.import(source)).toEqual({ recipes: 2, pictures: 0, droppedPictures: 2 })
  })

  it('writes a shared picture once and keeps it on both recipes', async () => {
    const id = cookbook.addPicture(PHOTO_JPEG)
    for (const title of ['One', 'Two']) {
      cookbook.store.recipes.create(recipeInput(cookbook.store.categoryId('Mains'), { title, image: { kind: 'set', imageId: id } }))
    }
    expect(await cookbook.import(await exportedFile(cookbook))).toEqual({ recipes: 2, pictures: 1, droppedPictures: 0 })
    const { recipes, files } = pendingRecipes()
    expect(recipes.map((recipe) => recipe.image)).toEqual([id, id])
    expect(files).toEqual([imageFileName(id)])
  })

  it('does not write pictures that no recipe references', async () => {
    const source = await sourceWithOnePicture()
    const extra = cookbook.addPicture(PHOTO_JPEG)
    editExportFile(source, (file) => file.prepare('INSERT INTO pictures (name, bytes) VALUES (?, ?)').run(imageFileName(extra), Buffer.from(PHOTO_JPEG)))
    expect(await cookbook.import(source)).toMatchObject({ pictures: 1 })
    expect(pendingRecipes().files).toHaveLength(1)
  })

  it('does not write a picture for a recipe whose image name is invalid even when the table holds valid bytes under that name', async () => {
    const source = await sourceWithOnePicture()
    editExportFile(source, (file) => file.exec("UPDATE recipes SET image_file = 'a/b.jpg'"))
    await expectDropped(source, 1)
  })
})

describe('the database that is built', () => {
  it('holds only the app schema: triggers, views, indexes and tables from the file do not survive', async () => {
    populate(cookbook)
    const source = await exportedFile(cookbook)
    editExportFile(source, (file) =>
      file.exec(`
        CREATE TABLE evil (x TEXT);
        CREATE VIEW evil_view AS SELECT title FROM recipes;
        CREATE INDEX evil_index ON recipes (title);
        CREATE TRIGGER evil_trigger AFTER INSERT ON recipes BEGIN DELETE FROM categories; END;
      `),
    )
    await cookbook.import(source)
    const pending = openDatabase(pendingImportPaths(cookbook.userData).database)
    const fresh = openDatabase(':memory:')
    try {
      const schemaOf = (db: typeof pending) => db.prepare('SELECT type, name, sql FROM sqlite_master ORDER BY name').all()
      expect(schemaOf(pending)).toEqual(schemaOf(fresh))
      expect(pending.pragma('user_version', { simple: true })).toBe(fresh.pragma('user_version', { simple: true }))
      expect(pending.pragma('foreign_keys', { simple: true })).toBe(1)
      expect(storeOn(pending).recipes.list()).toHaveLength(4)
    } finally {
      pending.close()
      fresh.close()
    }
  })

  it('keeps the exported category order but renumbers positions from zero', async () => {
    const source = await exportedFile(cookbook)
    editExportFile(source, (file) => {
      file.exec('UPDATE categories SET position = (8 - id) * 10 + 3')
    })
    await cookbook.import(source)
    const pending = openDatabase(pendingImportPaths(cookbook.userData).database)
    try {
      const rows = pending.prepare<[], { id: number; position: number }>('SELECT id, position FROM categories ORDER BY position').all()
      expect(rows.map((row) => row.position)).toEqual([0, 1, 2, 3, 4, 5, 6])
      expect(rows.map((row) => row.id)).toEqual([7, 6, 5, 4, 3, 2, 1])
    } finally {
      pending.close()
    }
  })

  it('imports an export with zero recipes into an empty cookbook that keeps its categories', async () => {
    const source = await exportedFile(cookbook)
    expect(await cookbook.import(source)).toEqual({ recipes: 0, pictures: 0, droppedPictures: 0 })
    const pending = openDatabase(pendingImportPaths(cookbook.userData).database)
    try {
      expect(storeOn(pending).recipes.list()).toEqual([])
      expect(storeOn(pending).categories.list()).toHaveLength(7)
    } finally {
      pending.close()
    }
  })
})

describe('the chosen file', () => {
  it('is never modified: same bytes, same modification time, nothing created beside it', async () => {
    populate(cookbook)
    const source = await exportedFile(cookbook)
    const folder = join(cookbook.directory.path, 'source-folder')
    mkdirSync(folder)
    const copy = join(folder, 'copy.cookbook')
    writeFileSync(copy, readFileSync(source))
    const hash = sha256Of(copy)
    const modified = statSync(copy).mtimeMs
    await cookbook.import(copy)
    expect(sha256Of(copy)).toBe(hash)
    expect(statSync(copy).mtimeMs).toBe(modified)
    expect(readdirSync(folder)).toEqual(['copy.cookbook'])
  })

  it('can be imported from a read-only file in a read-only folder', async () => {
    populate(cookbook)
    const source = await exportedFile(cookbook)
    const folder = join(cookbook.directory.path, 'locked')
    mkdirSync(folder)
    const locked = join(folder, 'locked.cookbook')
    writeFileSync(locked, readFileSync(source))
    chmodSync(locked, 0o444)
    chmodSync(folder, 0o555)
    try {
      await expect(cookbook.import(locked)).resolves.toMatchObject({ recipes: 4 })
      expect(readdirSync(folder)).toEqual(['locked.cookbook'])
    } finally {
      chmodSync(folder, 0o755)
    }
  })
})
