import type { Database } from 'better-sqlite3'
import { AppError } from '../../errors/appError'
import { ERRORS } from '../../errors/catalogue'

const SCHEMA_VERSION = 1

const SCHEMA = `
  CREATE TABLE categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    position INTEGER NOT NULL,
    color TEXT NOT NULL,
    image_file TEXT NULL
  );
  CREATE UNIQUE INDEX categories_name_nocase ON categories(name COLLATE NOCASE);
  INSERT INTO categories (name, position, color) VALUES
    ('Breakfasts', 1, 'sage'), ('Soups & Salads', 2, 'wheat'), ('Sides', 3, 'rose'), ('Mains', 4, 'sky'),
    ('Desserts & Baked Goods', 5, 'lavender'), ('Holiday Bakes', 6, 'apricot'), ('Cocktails', 7, 'mint');

  CREATE TABLE recipes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    category_id INTEGER NOT NULL REFERENCES categories(id),
    layout TEXT NOT NULL,
    total_time TEXT NOT NULL,
    yield TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    image_file TEXT NULL,
    notes TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE ingredients (
    recipe_id INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    text TEXT NOT NULL,
    PRIMARY KEY (recipe_id, position)
  );

  CREATE TABLE instructions (
    recipe_id INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    text TEXT NOT NULL,
    PRIMARY KEY (recipe_id, position)
  );
`

/** Creates the schema in a fresh database; a database from a newer app is refused. */
export function runMigrations(db: Database): void {
  const current = db.pragma('user_version', { simple: true })
  const applied = typeof current === 'number' ? current : 0
  if (applied > SCHEMA_VERSION) {
    throw new AppError(ERRORS.DATABASE_SCHEMA_TOO_NEW, { params: { found: applied, supported: SCHEMA_VERSION } })
  }
  if (applied === SCHEMA_VERSION) return
  db.transaction(() => {
    db.exec(SCHEMA)
    db.pragma(`user_version = ${SCHEMA_VERSION}`)
  })()
}
