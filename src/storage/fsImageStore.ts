import { mkdir, readdir, rename, stat, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseImageId } from '../domain/ids'
import { AppError } from '../errors/appError'
import { ERRORS } from '../errors/catalogue'
import { imageFileName } from '../images/imageFiles'
import type { CleanupSummary, ImageStore } from '../images/imageStore'
import type { Logger } from '../logger/logger'
import type { ImageFolders } from './imageFolders'

export interface FsImageStoreOptions {
  readonly folders: ImageFolders
  readonly newId: () => string
  readonly logger: Logger
}

function errorCodeOf(error: unknown): string {
  return typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string' ? error.code : 'unknown'
}

function storageFailure(cause: unknown): AppError {
  return new AppError(ERRORS.IMAGE_STORAGE_FAILURE, { cause: { code: errorCodeOf(cause) } })
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path)
    return true
  } catch (error: unknown) {
    if (errorCodeOf(error) === 'ENOENT') return false
    throw storageFailure(error)
  }
}

/** Names of the regular files in a folder; symlinks and folders are skipped and a missing folder is empty. */
async function regularFileNames(folder: string): Promise<string[]> {
  try {
    const entries = await readdir(folder, { withFileTypes: true })
    return entries.filter((entry) => entry.isFile()).map((entry) => entry.name)
  } catch (error: unknown) {
    if (errorCodeOf(error) === 'ENOENT') return []
    throw storageFailure(error)
  }
}

/** Pictures as files under the user-data folder. Writes that change stored pictures run one at a time. */
export function createFsImageStore(options: FsImageStoreOptions): ImageStore {
  const { folders, newId, logger } = options
  let queue: Promise<unknown> = Promise.resolve()

  const serially = <Result>(work: () => Promise<Result>): Promise<Result> => {
    const run = queue.then(work)
    queue = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }

  const attempt = async (operation: string, work: () => Promise<void>): Promise<boolean> => {
    try {
      await work()
      return true
    } catch (error: unknown) {
      logger.warn('picture cleanup step failed', { operation, code: errorCodeOf(error) })
      return false
    }
  }

  const clearStaged = async (): Promise<number> => {
    let cleared = 0
    for (const name of await regularFileNames(folders.staged)) {
      if (await attempt('clear_staged', () => unlink(join(folders.staged, name)))) cleared += 1
    }
    return cleared
  }

  const deleteUnreferenced = async (referenced: ReadonlySet<string>): Promise<number> => {
    let deleted = 0
    for (const name of await regularFileNames(folders.stored)) {
      if (referenced.has(name)) continue
      if (await attempt('delete_unreferenced', () => unlink(join(folders.stored, name)))) deleted += 1
    }
    return deleted
  }

  return {
    async stage(bytes) {
      const token = parseImageId(newId())
      try {
        await mkdir(folders.staged, { recursive: true })
        await writeFile(join(folders.staged, imageFileName(token)), bytes, { flag: 'wx' })
      } catch (error: unknown) {
        throw storageFailure(error)
      }
      return token
    },
    promote: (token) =>
      serially(async () => {
        const fileName = imageFileName(token)
        try {
          await mkdir(folders.stored, { recursive: true })
          await rename(join(folders.staged, fileName), join(folders.stored, fileName))
          return 'promoted'
        } catch (error: unknown) {
          if (errorCodeOf(error) !== 'ENOENT') throw storageFailure(error)
          if (await exists(join(folders.stored, fileName))) return 'already_promoted'
          throw new AppError(ERRORS.RECIPE_IMAGE_INVALID, { cause: { code: 'ENOENT' } })
        }
      }),
    remove: (imageId) =>
      serially(async () => {
        try {
          await unlink(join(folders.stored, imageFileName(imageId)))
        } catch (error: unknown) {
          if (errorCodeOf(error) !== 'ENOENT') throw storageFailure(error)
        }
      }),
    cleanup: (referenced) =>
      serially(async (): Promise<CleanupSummary> => {
        const stagedCleared = await clearStaged()
        const deleted = referenced === null ? 0 : await deleteUnreferenced(new Set([...referenced].map(imageFileName)))
        return { stagedCleared, deleted }
      }),
  }
}
