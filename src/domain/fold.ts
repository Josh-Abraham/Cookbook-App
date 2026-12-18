/** Lower-cases and strips combining accents, so "Éclair" and "eclair" compare equal; the one fold used for the query and, through SQLite's fold(), the columns. */
export function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}
