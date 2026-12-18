import type { Database } from 'better-sqlite3'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../recipes/database/openDatabase'
import { createSqliteCategoryRepository } from '../recipes/database/sqliteCategoryRepository'
import { createSqliteRecipeRepository } from '../recipes/database/sqliteRecipeRepository'
import { parseCategoryId } from '../recipes/ids'
import type { CategoryId } from '../recipes/ids'
import type { NewRecipe, Recipe, RecipeSummary } from '../recipes/recipe'
import type { CategoryRepository, RecipeRepository } from '../recipes/repository'
import type { LogFields, Logger } from '../logger/logger'

export const SEEDED_CATEGORY_NAMES = [
  'Breakfasts',
  'Soups & Salads',
  'Sides',
  'Mains',
  'Desserts & Baked Goods',
  'Holiday Bakes',
  'Cocktails',
] as const

export type SeededCategoryName = (typeof SEEDED_CATEGORY_NAMES)[number]

export interface TestStore {
  readonly db: Database
  readonly recipes: RecipeRepository
  readonly categories: CategoryRepository
  categoryId(name: SeededCategoryName): CategoryId
}

export function steppingClock(startIso = '2026-01-01T00:00:00.000Z'): () => Date {
  let current = new Date(startIso).getTime()
  return () => {
    const date = new Date(current)
    current += 60_000
    return date
  }
}

export function storeOn(db: Database, now: () => Date = steppingClock()): TestStore {
  const categories = createSqliteCategoryRepository(db)
  return {
    db,
    recipes: createSqliteRecipeRepository({ db, now }),
    categories,
    categoryId(name) {
      const found = categories.list().find((category) => category.name === name)
      if (found === undefined) throw new Error(`seeded category missing: ${name}`)
      return found.id
    },
  }
}

export function openTestStore(): TestStore {
  return storeOn(openDatabase(':memory:'))
}

export function recipeInput(categoryId: CategoryId, overrides: Partial<NewRecipe> = {}): NewRecipe {
  return {
    title: 'Pancakes',
    categoryId,
    layout: 'sidebar',
    totalTime: '30 min',
    yield: '4 servings',
    ingredients: ['2 cups flour', '2 eggs'],
    instructions: ['Mix.', 'Fry.'],
    notes: '',
    image: { kind: 'none' },
    ...overrides,
  }
}

export function summaryOf(recipe: Recipe): RecipeSummary {
  const { id, title, categoryId, layout, image, totalTime, yield: yieldText, updatedAt } = recipe
  return { id, title, categoryId, layout, image, totalTime, yield: yieldText, updatedAt }
}

export function rawRecipeInput(categoryId: number, overrides: Readonly<Record<string, unknown>> = {}): Record<string, unknown> {
  return {
    title: 'Pancakes',
    categoryId,
    layout: 'sidebar',
    totalTime: '30 min',
    yield: '4 servings',
    ingredients: ['2 cups flour'],
    instructions: ['Mix.'],
    notes: '',
    image: { kind: 'none' },
    ...overrides,
  }
}

export function numberedRows(prefix: string, count: number): string[] {
  return Array.from({ length: count }, (_, index) => `${prefix} ${index + 1}`)
}

export function countRows(db: Database, table: 'recipes' | 'ingredients' | 'instructions' | 'categories'): number {
  const row = db.prepare<[], { total: number }>(`SELECT COUNT(*) AS total FROM ${table}`).get()
  return row?.total ?? 0
}

export interface LogEntry {
  readonly level: 'debug' | 'info' | 'warn' | 'error'
  readonly message: string
  readonly fields: LogFields
}

export interface CapturingLogger extends Logger {
  readonly entries: LogEntry[]
}

export function capturingLogger(): CapturingLogger {
  const entries: LogEntry[] = []
  const record = (level: LogEntry['level']) => (message: string, fields: LogFields = {}) => {
    entries.push({ level, message, fields })
  }
  return { entries, debug: record('debug'), info: record('info'), warn: record('warn'), error: record('error') }
}

export interface TempDirectory {
  readonly path: string
  file(name: string): string
  remove(): void
}

export function makeTempDirectory(): TempDirectory {
  const path = mkdtempSync(join(tmpdir(), 'cookbook-test-'))
  return { path, file: (name) => join(path, name), remove: () => rmSync(path, { recursive: true, force: true }) }
}
