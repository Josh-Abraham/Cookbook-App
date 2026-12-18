import { mkdir, rm } from 'node:fs/promises'
import type { SingleFlight } from '../import/singleFlight'
import { writeFileDurably } from '../storage/durableFile'
import type { CookbookFileRestorer, CookbookImportSummary } from './cookbookPorts'
import { pendingImportPaths } from './cookbookPaths'

export interface CookbookImporterDependencies {
  readonly userData: string
  readonly guard: SingleFlight
  readonly restore: CookbookFileRestorer
}

const REMOVE_OPTIONS = { recursive: true, force: true, maxRetries: 5 } as const

/** Builds pending-import/ from the chosen file for the next startup to swap in; a failure removes it and changes nothing else. */
export function createCookbookImporter(dependencies: CookbookImporterDependencies): (source: string) => Promise<CookbookImportSummary> {
  const { userData, guard, restore } = dependencies
  const pending = pendingImportPaths(userData)
  return async (source) => {
    const release = guard.enter()
    try {
      await rm(pending.folder, REMOVE_OPTIONS)
      await mkdir(pending.images, { recursive: true })
      try {
        const summary = restore({ sourcePath: source, databasePath: pending.database, imagesFolder: pending.images })
        writeFileDurably(pending.complete, new TextEncoder().encode('complete'))
        return summary
      } catch (error: unknown) {
        await rm(pending.folder, REMOVE_OPTIONS)
        throw error
      }
    } finally {
      release()
    }
  }
}
