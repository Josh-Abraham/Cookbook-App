import { spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdir, realpath, rm, writeFile } from 'node:fs/promises'
import { constants as osConstants, setPriority } from 'node:os'
import { delimiter, join, relative } from 'node:path'
import { StringDecoder } from 'node:string_decoder'
import { AppError } from '../../errors/appError'
import { ERRORS } from '../../errors/catalogue'
import type { HandwritingRead, HandwritingReader, PreparedImage } from './handwritingReader'
import type { Logger } from '../../logger/logger'
import { raceDeadline } from '../../shared/raceDeadline'
import { READER_MODEL, READER_PROJECTOR } from './readerManifest'

const IMAGE_FILE = 'page.png'
const PROMPT = 'Text Recognition:'
const CONTEXT_TOKENS = '4608'
const MAX_NEW_TOKENS = '2048'
const MAX_STDOUT_BYTES = 200_000
const MISSING_RUNTIME_EXIT_CODE = 0xc0000000
const SPAWN_FAILURES_MEANING_UNAVAILABLE: ReadonlySet<string> = new Set(['ENOENT', 'EACCES'])
const ALWAYS_PASSED_VARIABLES = ['SystemRoot', 'windir', 'TEMP', 'TMP'] as const

export interface LlamaHandwritingReaderOptions {
  /** The executable, and the arguments that come before the reader's own (tests run a script through node). */
  readonly command: string
  readonly leadingArgs: ReadonlyArray<string>
  readonly readerFolder: string
  /** Each page gets its own folder here, which is the child's working directory, and is removed afterwards. */
  readonly tmpRoot: string
  readonly deadlineMs: number
  readonly threads: number
  readonly platform: NodeJS.Platform
  /** The environment the child's is drawn from; only an allowlist of it is passed on. */
  readonly environment: NodeJS.ProcessEnv
  readonly extraEnvironment?: Readonly<Record<string, string>>
  readonly logger: Logger
}

export interface HandwritingProcess extends HandwritingReader {
  /** Kills the running child, if any; for before-quit. */
  shutdown(): void
}

interface ChildExit {
  readonly code: number | null
  readonly signal: NodeJS.Signals | null
}

/** A reader for a platform without one: every read says it cannot run. */
export const UNAVAILABLE_HANDWRITING_PROCESS: HandwritingProcess = {
  read: () => Promise.reject(new AppError(ERRORS.HANDWRITING_READER_UNAVAILABLE)),
  shutdown: () => undefined,
}

/** Half the processors, at least one and at most eight, so the interface stays responsive. */
export function handwritingThreads(availableParallelism: number): number {
  return Math.min(8, Math.max(1, Math.floor(availableParallelism / 2)))
}

/** The error's code (ENOENT, EPERM, ...) and nothing else, so logs never carry paths. */
export function codeOf(error: unknown): string {
  return typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string' ? error.code : 'unknown'
}

function childEnvironment(options: LlamaHandwritingReaderOptions): NodeJS.ProcessEnv {
  const { environment, readerFolder, platform } = options
  const passed: Record<string, string> = { PATH: [readerFolder, environment['PATH']].filter((part) => part !== undefined && part !== '').join(delimiter) }
  const names = platform === 'darwin' ? [...ALWAYS_PASSED_VARIABLES, 'HOME'] : ALWAYS_PASSED_VARIABLES
  for (const name of names) {
    const value = environment[name]
    if (value !== undefined) passed[name] = value
  }
  return { ...passed, ...options.extraEnvironment }
}

/** folder and readerFolder are real paths: a relative path is resolved by the child from the real working directory, so a symlinked parent (macOS /var) would break it. */
function readerArguments(options: LlamaHandwritingReaderOptions, folder: string, readerFolder: string): string[] {
  const fromFolder = (file: string): string => relative(folder, file)
  return [
    ...options.leadingArgs,
    '-m', fromFolder(join(readerFolder, READER_MODEL.name)),
    '--mmproj', fromFolder(join(readerFolder, READER_PROJECTOR.name)),
    '--image', fromFolder(join(folder, IMAGE_FILE)),
    '-p', PROMPT,
    '-c', CONTEXT_TOKENS,
    '--temp', '0',
    '-n', MAX_NEW_TOKENS,
    '-t', String(options.threads),
  ]
}

/** Runs llama-mtmd-cli once per page as a child process with the model loaded each time, at most one at a time. */
export function createLlamaHandwritingReader(options: LlamaHandwritingReaderOptions): HandwritingProcess {
  const { logger } = options
  let current: ChildProcess | null = null
  let unavailable = false
  let queue: Promise<unknown> = Promise.resolve()

  const markUnavailable = (code: string): AppError => {
    if (!unavailable) logger.warn('handwriting reader cannot run', { code })
    unavailable = true
    return new AppError(ERRORS.HANDWRITING_READER_UNAVAILABLE, { cause: { code } })
  }

  const lowerPriority = (child: ChildProcess): void => {
    if (child.pid === undefined) return
    try {
      setPriority(child.pid, osConstants.priority.PRIORITY_BELOW_NORMAL)
    } catch (error: unknown) {
      logger.warn('handwriting reader priority not lowered', { code: codeOf(error) })
    }
  }

  const finished = (exit: ChildExit, cappedByUs: boolean, text: string): string => {
    if (cappedByUs || exit.code === 0) return text.replace(/\r\n|\r/g, '\n')
    if (exit.code !== null && exit.code >= MISSING_RUNTIME_EXIT_CODE) throw markUnavailable(`exit_${exit.code.toString(16)}`)
    throw new AppError(ERRORS.INTERNAL_ERROR, { cause: { exitCode: exit.code, signal: exit.signal } })
  }

  const runChild = async (folder: string, readerFolder: string): Promise<string> => {
    const child = spawn(options.command, readerArguments(options, folder, readerFolder), {
      cwd: folder,
      env: childEnvironment(options),
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      shell: false,
    })
    current = child
    const decoder = new StringDecoder('utf8')
    let text = ''
    let bytesKept = 0
    child.stderr.resume()
    child.stdout.on('data', (chunk: Buffer) => {
      const room = MAX_STDOUT_BYTES - bytesKept
      if (room <= 0) return
      const kept = chunk.subarray(0, room)
      bytesKept += kept.length
      text += decoder.write(kept)
      if (bytesKept >= MAX_STDOUT_BYTES) child.kill('SIGKILL')
    })
    const exited = new Promise<ChildExit>((resolve, reject) => {
      child.once('error', reject)
      child.once('close', (code, signal) => resolve({ code, signal }))
    })
    lowerPriority(child)
    try {
      const outcome = await raceDeadline(exited, options.deadlineMs)
      if (outcome.timedOut) {
        child.kill('SIGKILL')
        await exited.catch(() => undefined)
        throw new AppError(ERRORS.HANDWRITING_READER_TOO_SLOW)
      }
      return finished(outcome.value, bytesKept >= MAX_STDOUT_BYTES, text + decoder.end())
    } catch (error: unknown) {
      if (error instanceof AppError) throw error
      const code = codeOf(error)
      if (SPAWN_FAILURES_MEANING_UNAVAILABLE.has(code)) throw markUnavailable(code)
      throw new AppError(ERRORS.INTERNAL_ERROR, { cause: { errorName: error instanceof Error ? error.name : 'unknown', code } })
    } finally {
      current = null
    }
  }

  const removeFolder = async (folder: string): Promise<void> => {
    try {
      await rm(folder, { recursive: true, force: true, maxRetries: 5 })
    } catch (error: unknown) {
      logger.warn('handwriting temp folder not removed', { code: codeOf(error) })
    }
  }

  const preparedFolders = async (folder: string, image: PreparedImage): Promise<{ readonly cwd: string; readonly readerFolder: string }> => {
    try {
      await mkdir(folder, { recursive: true })
      await writeFile(join(folder, IMAGE_FILE), image.png)
      return { cwd: await realpath(folder), readerFolder: await realpath(options.readerFolder) }
    } catch (error: unknown) {
      throw new AppError(ERRORS.INTERNAL_ERROR, { cause: { code: codeOf(error) } })
    }
  }

  const readNow = async (image: PreparedImage): Promise<HandwritingRead> => {
    if (unavailable) throw new AppError(ERRORS.HANDWRITING_READER_UNAVAILABLE)
    const startedAt = performance.now()
    const folder = join(options.tmpRoot, randomUUID())
    try {
      const { cwd, readerFolder } = await preparedFolders(folder, image)
      const text = await runChild(cwd, readerFolder)
      return { text, durationMs: performance.now() - startedAt }
    } finally {
      await removeFolder(folder)
    }
  }

  return {
    read(image) {
      const run = queue.then(() => readNow(image))
      queue = run.then(
        () => undefined,
        () => undefined,
      )
      return run
    },
    shutdown() {
      current?.kill('SIGKILL')
    },
  }
}
