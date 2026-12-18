import Database from 'better-sqlite3'
import type { Database as SqliteDatabase } from 'better-sqlite3'
import type { CategoryName, CategorySummary } from '../domain/category'
import { fold } from '../domain/fold'
import { parseCategoryId } from '../domain/ids'
import type { CategoryId } from '../domain/ids'
import type { Category } from '../domain/recipe'
import type { CategoryRepository } from '../domain/repository'
import { AppError } from '../errors/appError'
import { ERRORS } from '../errors/catalogue'
import { guardDatabase } from './guard'

interface CategoryRow {
  readonly id: number
  readonly name: string
}

type CategoryCountRow = CategoryRow & { readonly recipe_count: number }

function isConstraint(error: unknown, code: string): boolean {
  return error instanceof Database.SqliteError && error.code === code
}

export function createSqliteCategoryRepository(db: SqliteDatabase): CategoryRepository {
  const allRows = (): CategoryRow[] =>
    db.prepare<[], CategoryRow>('SELECT id, name FROM categories ORDER BY position, id').all()

  const requireRow = (id: CategoryId): CategoryRow => {
    const row = db.prepare<[number], CategoryRow>('SELECT id, name FROM categories WHERE id = ?').get(id)
    if (row === undefined) throw new AppError(ERRORS.CATEGORY_NOT_FOUND, { params: { id } })
    return row
  }

  const requireNameFree = (name: CategoryName, ownId: number): void => {
    const taken = allRows().some((row) => row.id !== ownId && fold(row.name) === fold(name))
    if (taken) throw new AppError(ERRORS.CATEGORY_NAME_TAKEN, { params: { name } })
  }

  const setPositions = (ids: readonly number[]): void => {
    const update = db.prepare<[number, number]>('UPDATE categories SET position = ? WHERE id = ?')
    ids.forEach((id, position) => update.run(position, id))
  }

  const toCategory = (id: number, name: string): Category => ({ id: parseCategoryId(id), name })

  const createCategory = db.transaction((name: CategoryName): Category => {
    requireNameFree(name, 0)
    const result = db
      .prepare<[string]>('INSERT INTO categories (name, position) SELECT ?, COALESCE(MAX(position), -1) + 1 FROM categories')
      .run(name)
    return toCategory(Number(result.lastInsertRowid), name)
  })

  const renameCategory = db.transaction((id: CategoryId, name: CategoryName): Category => {
    requireRow(id)
    requireNameFree(name, id)
    db.prepare<[string, number]>('UPDATE categories SET name = ? WHERE id = ?').run(name, id)
    return toCategory(id, name)
  })

  const reorderCategories = db.transaction((ids: readonly CategoryId[]): void => {
    const current = allRows().map((row) => row.id)
    const given = new Set<number>(ids)
    const exact = ids.length === current.length && given.size === ids.length && current.every((id) => given.has(id))
    if (!exact) throw new AppError(ERRORS.CATEGORY_ORDER_INVALID)
    setPositions(ids)
  })

  const deleteCategory = db.transaction((id: CategoryId): void => {
    const row = requireRow(id)
    const rows = allRows()
    if (rows.length === 1) throw new AppError(ERRORS.CATEGORY_LAST)
    const recipes = db.prepare<[number], { total: number }>('SELECT COUNT(*) AS total FROM recipes WHERE category_id = ?').get(id)
    if ((recipes?.total ?? 0) > 0) throw new AppError(ERRORS.CATEGORY_NOT_EMPTY, { params: { name: row.name } })
    db.prepare<[number]>('DELETE FROM categories WHERE id = ?').run(id)
    setPositions(rows.filter((other) => other.id !== id).map((other) => other.id))
  })

  const translatingConflicts = <Result>(name: string, operation: () => Result): Result =>
    guardDatabase(() => {
      try {
        return operation()
      } catch (error: unknown) {
        if (isConstraint(error, 'SQLITE_CONSTRAINT_UNIQUE')) throw new AppError(ERRORS.CATEGORY_NAME_TAKEN, { params: { name }, cause: error })
        throw error
      }
    })

  return {
    list: () =>
      guardDatabase(() =>
        db
          .prepare<[], CategoryCountRow>(
            `SELECT categories.id, categories.name, COUNT(recipes.id) AS recipe_count
             FROM categories LEFT JOIN recipes ON recipes.category_id = categories.id
             GROUP BY categories.id ORDER BY categories.position, categories.id`,
          )
          .all()
          .map((row): CategorySummary => ({ ...toCategory(row.id, row.name), recipeCount: row.recipe_count })),
      ),
    create: (name) => translatingConflicts(name, () => createCategory(name)),
    rename: (id, name) => translatingConflicts(name, () => renameCategory(id, name)),
    reorder: (ids) => guardDatabase(() => reorderCategories(ids)),
    delete: (id) =>
      guardDatabase(() => {
        try {
          deleteCategory(id)
        } catch (error: unknown) {
          if (!isConstraint(error, 'SQLITE_CONSTRAINT_FOREIGNKEY')) throw error
          throw new AppError(ERRORS.CATEGORY_NOT_EMPTY, { params: { name: String(id) }, cause: error })
        }
      }),
  }
}
