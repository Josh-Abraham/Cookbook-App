import { realpath, rename, rm } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { AppError } from '../errors/appError'
import { ERRORS } from '../errors/catalogue'
import type { SingleFlight } from '../shared/singleFlight'
import type { CookbookExportSummary, CookbookFileWriter } from './cookbookPorts'

export interface CookbookExporterDependencies {
  readonly userData: string
  readonly guard: SingleFlight
  readonly writeFile: CookbookFileWriter
  readonly newTemporaryName: () => string
}

function isInside(folder: string, path: string): boolean {
  const from = relative(folder, path)
  return from !== '' && !from.startsWith('..') && !isAbsolute(from)
}

/** The real path of the nearest existing ancestor, with the not-yet-existing rest appended. */
async function realPathOfPossiblyMissing(path: string): Promise<string> {
  const absolute = resolve(path)
  try {
    return await realpath(absolute)
  } catch (error: unknown) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error
    return join(await realPathOfPossiblyMissing(dirname(absolute)), basename(absolute))
  }
}

async function reachesInside(folder: string, target: string): Promise<boolean> {
  return isInside(await realPathOfPossiblyMissing(folder), await realPathOfPossiblyMissing(target))
}

/** Writes the cookbook to a temporary name beside the target and renames it into place, so a failure never leaves a partial file at the target. */
export function createCookbookExporter(dependencies: CookbookExporterDependencies): (target: string) => Promise<CookbookExportSummary> {
  const { userData, guard, writeFile, newTemporaryName } = dependencies
  return async (target) => {
    const release = guard.enter()
    try {
      if (await reachesInside(userData, target)) throw new AppError(ERRORS.COOKBOOK_EXPORT_TARGET_INVALID)
      const temporary = `${target}.${newTemporaryName()}.tmp`
      try {
        const summary = writeFile(temporary)
        await rename(temporary, target)
        return summary
      } catch (error: unknown) {
        await rm(temporary, { force: true })
        await rm(`${temporary}-journal`, { force: true })
        throw error
      }
    } finally {
      release()
    }
  }
}
