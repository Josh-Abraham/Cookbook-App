import Database from 'better-sqlite3'
import { expect, it } from 'vitest'

it('opens an in-memory better-sqlite3 database under the test runner', () => {
  const db = new Database(':memory:')
  expect(db.prepare('select 1 as one').get()).toEqual({ one: 1 })
  db.close()
})
