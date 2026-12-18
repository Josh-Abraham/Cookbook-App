import Database from 'better-sqlite3'
import type { Database as SqliteDatabase } from 'better-sqlite3'
import { fold } from '../domain/fold'
import { runMigrations } from './migrations'
import { guardDatabase } from './guard'

/** Opens (creating if needed) the SQLite file, enables foreign keys, registers fold() and migrates it. */
export function openDatabase(filePath: string): SqliteDatabase {
  return guardDatabase(() => {
    const db = new Database(filePath)
    try {
      db.pragma('foreign_keys = ON')
      db.function('fold', { deterministic: true }, fold)
      runMigrations(db)
      return db
    } catch (error: unknown) {
      db.close()
      throw error
    }
  })
}
