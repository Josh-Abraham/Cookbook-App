import { mkdir, rename, rm, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { AppError } from '../errors/appError'
import { ERRORS } from '../errors/catalogue'
import type { Logger } from '../logger/logger'
import { writeFileDurably } from '../storage/durableFile'
import { liveCookbookPaths, pendingImportPaths } from './cookbookPaths'

export type PendingImportOutcome = 'applied' | 'discarded' | 'none'

export interface ApplyPendingImportOptions {
  readonly userData: string
  readonly now: () => Date
  readonly logger: Logger
}

const REMOVE_OPTIONS = { recursive: true, force: true, maxRetries: 5 } as const
const RETRYABLE_CODES: ReadonlySet<string> = new Set(['EBUSY', 'EPERM'])
const RENAME_ATTEMPTS = 5
const RENAME_RETRY_DELAY_MS = 100

function codeOf(error: unknown): string | undefined {
  return error instanceof Error && 'code' in error && typeof error.code === 'string' ? error.code : undefined
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path)
    return true
  } catch (error: unknown) {
    if (codeOf(error) === 'ENOENT') return false
    throw error
  }
}

async function renameWithRetry(from: string, to: string): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await rename(from, to)
      return
    } catch (error: unknown) {
      const code = codeOf(error)
      if (attempt >= RENAME_ATTEMPTS || code === undefined || !RETRYABLE_CODES.has(code)) throw error
      await new Promise((resolve) => setTimeout(resolve, RENAME_RETRY_DELAY_MS * attempt))
    }
  }
}

async function moveIfPresent(from: string, to: string): Promise<void> {
  if (!(await exists(from))) return
  await mkdir(dirname(to), { recursive: true })
  await renameWithRetry(from, to)
}

function safeTimestamp(date: Date): string {
  return date.toISOString().replace(/[:.]/g, '-')
}

/**
 * Applies a complete pending import before the database opens: the live files move into before-import/<timestamp>/,
 * then the prepared pictures and database move into place. Every step moves only what still exists, and a marker
 * written once the live files are out stops a re-run from moving the new files out again.
 */
async function swapIn(options: ApplyPendingImportOptions): Promise<void> {
  const { userData, now } = options
  const live = liveCookbookPaths(userData)
  const pending = pendingImportPaths(userData)

  if (!(await exists(pending.liveMoved))) {
    const safety = join(live.beforeImport, safeTimestamp(now()))
    await moveIfPresent(live.database, join(safety, 'cookbook.db'))
    for (const suffix of live.databaseSidecarSuffixes) await moveIfPresent(`${live.database}${suffix}`, join(safety, `cookbook.db${suffix}`))
    await moveIfPresent(live.images, join(safety, 'images'))
    writeFileDurably(pending.liveMoved, new TextEncoder().encode('live files moved'))
  }

  await moveIfPresent(pending.images, live.images)
  await moveIfPresent(pending.database, live.database)
  await rm(pending.folder, REMOVE_OPTIONS)
}

/** Startup step, before openDatabase: swaps in a complete pending import, discards an incomplete one, or does nothing. */
export async function applyPendingImport(options: ApplyPendingImportOptions): Promise<PendingImportOutcome> {
  const pending = pendingImportPaths(options.userData)
  if (!(await exists(pending.folder))) return 'none'
  try {
    if (!(await exists(pending.complete))) {
      await rm(pending.folder, REMOVE_OPTIONS)
      options.logger.warn('incomplete pending import discarded')
      return 'discarded'
    }
    await swapIn(options)
  } catch (error: unknown) {
    throw new AppError(ERRORS.INTERNAL_ERROR, { cause: error })
  }
  options.logger.info('pending import applied')
  return 'applied'
}
