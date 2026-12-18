import { join } from 'node:path'
import { imageFoldersUnder } from '../storage/imageFolders'

export interface LiveCookbookPaths {
  readonly database: string
  readonly databaseSidecarSuffixes: readonly string[]
  readonly images: string
  readonly beforeImport: string
}

export interface PendingImportPaths {
  readonly folder: string
  readonly database: string
  readonly images: string
  readonly complete: string
  readonly liveMoved: string
}

export function liveCookbookPaths(userData: string): LiveCookbookPaths {
  const database = join(userData, 'cookbook.db')
  return {
    database,
    databaseSidecarSuffixes: ['-journal', '-wal', '-shm'],
    images: imageFoldersUnder(userData).stored,
    beforeImport: join(userData, 'before-import'),
  }
}

export function pendingImportPaths(userData: string): PendingImportPaths {
  const folder = join(userData, 'pending-import')
  return {
    folder,
    database: join(folder, 'cookbook.db'),
    images: join(folder, 'images'),
    complete: join(folder, 'complete'),
    liveMoved: join(folder, 'live-moved'),
  }
}
