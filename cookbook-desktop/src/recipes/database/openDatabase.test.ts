import Database from 'better-sqlite3'
import { writeFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppError } from '../../errors/appError'
import { SEEDED_CATEGORY_NAMES, countRows, makeTempDirectory, recipeInput, storeOn, summaryOf } from '../../testSupport/fixtures'
import type { TempDirectory } from '../../testSupport/fixtures'
import { openDatabase } from './openDatabase'
import { runMigrations } from './migrations'

let directory: TempDirectory

beforeEach(() => {
  directory = makeTempDirectory()
})
afterEach(() => {
  directory.remove()
})

describe('openDatabase', () => {
  it('creates and migrates a missing file with the seeded categories', () => {
    const path = directory.file('cookbook.db')
    const db = openDatabase(path)
    const store = storeOn(db)
    expect(store.categories.list().map((category) => category.name)).toEqual([...SEEDED_CATEGORY_NAMES])
    expect(store.recipes.list()).toEqual([])
    expect(db.pragma('user_version', { simple: true })).toBe(1)
    expect(db.pragma('foreign_keys', { simple: true })).toBe(1)
    db.close()
  })

  it('keeps recipes across a close and reopen, with migrations not re-seeding', () => {
    const path = directory.file('cookbook.db')
    const first = storeOn(openDatabase(path))
    const mains = first.categoryId('Mains')
    const kept = first.recipes.create(recipeInput(mains, { title: 'Kept', ingredients: ['b', 'a'], instructions: ['2', '1'] }))
    const deleted = first.recipes.create(recipeInput(mains, { title: 'Deleted' }))
    first.recipes.delete(deleted.id)
    first.db.close()

    const second = storeOn(openDatabase(path))
    expect(second.recipes.list()).toEqual([summaryOf(kept)])
    expect(countRows(second.db, 'categories')).toBe(7)
    second.db.close()
  })

  it('runs migrations twice without error or duplicate data', () => {
    const db = openDatabase(':memory:')
    runMigrations(db)
    runMigrations(db)
    expect(countRows(db, 'categories')).toBe(7)
    expect(db.pragma('user_version', { simple: true })).toBe(1)
    db.close()
  })

  it.each([2, 99])('refuses a database file at schema version %i with DATABASE_SCHEMA_TOO_NEW and leaves it untouched', (version) => {
    const path = directory.file('future.db')
    const future = new Database(path)
    future.pragma(`user_version = ${version}`)
    future.close()
    expect(() => openDatabase(path)).toThrow(expect.objectContaining({ code: 'DATABASE_SCHEMA_TOO_NEW' }))
    const after = new Database(path)
    expect(after.pragma('user_version', { simple: true })).toBe(version)
    expect(after.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type = 'table'").get()).toEqual({ n: 0 })
    after.close()
  })

  it('seeds the seven categories at positions 1 to 7 in order', () => {
    const db = openDatabase(':memory:')
    const rows = db.prepare('SELECT name, position FROM categories ORDER BY position').all()
    expect(rows).toEqual(SEEDED_CATEGORY_NAMES.map((name, index) => ({ name, position: index + 1 })))
    db.close()
  })

  it('rejects a category name that differs only by case at the database level', () => {
    const db = openDatabase(':memory:')
    expect(() => db.prepare("INSERT INTO categories (name, position, color) VALUES ('MAINS', 8, 'stone')").run()).toThrow(/UNIQUE/)
    db.close()
  })

  it('translates a corrupt file into a DATABASE_FAILURE catalogue error', () => {
    const path = directory.file('corrupt.db')
    writeFileSync(path, 'this is not a sqlite database file '.repeat(200))
    expect(() => openDatabase(path)).toThrow(expect.objectContaining({ code: 'DATABASE_FAILURE' }))
  })
})
