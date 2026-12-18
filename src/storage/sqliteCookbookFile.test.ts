import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { liveCookbookPaths } from '../backup/cookbookPaths'
import { imageFileName } from '../images/imageFiles'
import { PHOTO_JPEG, exportedFile, openTempCookbook, populate, snapshotTree } from '../testSupport/cookbookSupport'
import type { TestCookbook } from '../testSupport/cookbookSupport'
import { recipeInput } from '../testSupport/fixtures'

let cookbook: TestCookbook

beforeEach(() => {
  cookbook = openTempCookbook()
})
afterEach(() => {
  cookbook.close()
  cookbook.directory.remove()
})

function readFrom<Value>(path: string, read: (file: Database.Database) => Value): Value {
  const file = new Database(path, { readonly: true })
  try {
    return read(file)
  } finally {
    file.close()
  }
}

function tableNames(path: string): string[] {
  return readFrom(path, (file) =>
    file
      .prepare<[], { name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
      .all()
      .map((row) => row.name),
  )
}

describe('export file contents', () => {
  it('holds exactly the marker, the app tables and the pictures table', async () => {
    populate(cookbook)
    const path = await exportedFile(cookbook)
    expect(tableNames(path)).toEqual(['categories', 'cookbook_export', 'ingredients', 'instructions', 'pictures', 'recipes'])
    expect(readFrom(path, (file) => file.prepare('SELECT version FROM cookbook_export').all())).toEqual([{ version: 1 }])
  })

  it('copies categories with positions, recipes with notes and ordered ingredient and instruction rows exactly as stored', async () => {
    populate(cookbook)
    const live = cookbook.store.db
    const path = await exportedFile(cookbook)
    const same = (sql: string): void => {
      expect(readFrom(path, (file) => file.prepare(sql).all())).toEqual(live.prepare(sql).all())
    }
    same('SELECT id, name, position FROM categories ORDER BY id')
    same('SELECT id, title, category_id, total_time, yield, notes, image_file, created_at, updated_at FROM recipes ORDER BY id')
    same('SELECT recipe_id, position, text FROM ingredients ORDER BY recipe_id, position')
    same('SELECT recipe_id, position, text FROM instructions ORDER BY recipe_id, position')
  })

  it('includes each referenced picture once with identical bytes and reports the counts', async () => {
    const { pictureA, pictureB } = populate(cookbook)
    const target = join(cookbook.directory.path, 'counts.cookbook')
    expect(await cookbook.export(target)).toEqual({ recipes: 4, pictures: 2, missingPictures: 0 })
    const rows = readFrom(target, (file) => file.prepare<[], { name: string; bytes: Buffer }>('SELECT name, bytes FROM pictures ORDER BY name').all())
    expect(rows.map((row) => row.name).sort()).toEqual([imageFileName(pictureA), imageFileName(pictureB)].sort())
    for (const row of rows) {
      const original = readFileSync(join(liveCookbookPaths(cookbook.userData).images, row.name))
      expect(Buffer.compare(row.bytes, original)).toBe(0)
    }
  })

  it('leaves out stored pictures no recipe references, and staged pictures', async () => {
    populate(cookbook)
    cookbook.addPicture(PHOTO_JPEG)
    cookbook.putPicture('staged', PHOTO_JPEG)
    const path = await exportedFile(cookbook)
    expect(readFrom(path, (file) => file.prepare('SELECT name FROM pictures').all())).toHaveLength(2)
  })

  it('exports a recipe whose picture file is missing with no picture, counts it and keeps the live row', async () => {
    const id = cookbook.addPicture(PHOTO_JPEG)
    cookbook.store.recipes.create(recipeInput(cookbook.store.categoryId('Mains'), { title: 'Gone', image: { kind: 'set', imageId: id } }))
    cookbook.store.recipes.create(recipeInput(cookbook.store.categoryId('Mains'), { title: 'Here' }))
    rmSync(join(liveCookbookPaths(cookbook.userData).images, imageFileName(id)))
    const target = join(cookbook.directory.path, 'missing.cookbook')
    expect(await cookbook.export(target)).toEqual({ recipes: 2, pictures: 0, missingPictures: 1 })
    expect(readFrom(target, (file) => file.prepare('SELECT title, image_file FROM recipes ORDER BY id').all())).toEqual([
      { title: 'Gone', image_file: null },
      { title: 'Here', image_file: null },
    ])
    expect(cookbook.store.db.prepare('SELECT image_file FROM recipes WHERE title = ?').get('Gone')).toEqual({ image_file: imageFileName(id) })
  })

  it.each(['../../outside.jpg', 'not-a-uuid.jpg', ''])('never reads a file for the live picture name %j', async (name) => {
    cookbook.store.recipes.create(recipeInput(cookbook.store.categoryId('Mains')))
    cookbook.store.db.prepare('UPDATE recipes SET image_file = ?').run(name)
    writeFileSync(join(cookbook.directory.path, 'outside.jpg'), PHOTO_JPEG)
    const target = join(cookbook.directory.path, 'names.cookbook')
    expect(await cookbook.export(target)).toEqual({ recipes: 1, pictures: 0, missingPictures: 1 })
    expect(readFrom(target, (file) => file.prepare('SELECT image_file FROM recipes').all())).toEqual([{ image_file: null }])
    expect(readFrom(target, (file) => file.prepare('SELECT name FROM pictures').all())).toEqual([])
  })

  it('exports an empty cookbook with its categories', async () => {
    const target = join(cookbook.directory.path, 'empty.cookbook')
    expect(await cookbook.export(target)).toEqual({ recipes: 0, pictures: 0, missingPictures: 0 })
    expect(readFrom(target, (file) => file.prepare('SELECT COUNT(*) AS total FROM categories').get())).toEqual({ total: 6 })
  })

  it('does not change the live database or any picture', async () => {
    populate(cookbook)
    const before = snapshotTree(cookbook.userData)
    await exportedFile(cookbook)
    expect(snapshotTree(cookbook.userData)).toEqual(before)
  })

  it('leaves no journal or temporary file beside the target', async () => {
    populate(cookbook)
    await exportedFile(cookbook, 'only.cookbook')
    expect(readdirSync(cookbook.directory.path).sort()).toEqual(['only.cookbook', 'userData'])
  })
})
