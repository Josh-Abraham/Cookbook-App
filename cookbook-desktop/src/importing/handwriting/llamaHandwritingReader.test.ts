import { chmod, mkdir, mkdtemp, readdir, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { delimiter, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '../../errors/appError'
import { capturingLogger } from '../../testSupport/fixtures'
import type { CapturingLogger } from '../../testSupport/fixtures'
import { createLlamaHandwritingReader, handwritingThreads, UNAVAILABLE_HANDWRITING_PROCESS } from './llamaHandwritingReader'
import type { HandwritingProcess, LlamaHandwritingReaderOptions } from './llamaHandwritingReader'
import { READER_MODEL, READER_PROJECTOR } from './readerManifest'

const FAKE_SCRIPT = fileURLToPath(new URL('../../testSupport/fakeHandwritingReader.mjs', import.meta.url))
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4, 5])
const RUN_AS_NODE = { ELECTRON_RUN_AS_NODE: '1' }

let root: string
let readerFolder: string
let tmpRoot: string
let logger: CapturingLogger
let started: HandwritingProcess[]

interface Setup {
  readonly mode?: string
  readonly text?: string
  readonly deadlineMs?: number
  readonly extra?: Readonly<Record<string, string>>
  readonly overrides?: Partial<LlamaHandwritingReaderOptions>
}

function makeReader(setup: Setup = {}): HandwritingProcess {
  const reader = createLlamaHandwritingReader({
    command: process.execPath,
    leadingArgs: [FAKE_SCRIPT],
    readerFolder,
    tmpRoot,
    deadlineMs: setup.deadlineMs ?? 20_000,
    threads: 3,
    platform: 'darwin',
    environment: { PATH: '/usr/bin:/bin', HOME: '/home/someone', SECRET_TOKEN: 'hunter2', SystemRoot: 'C:\\Windows', windir: 'C:\\Windows', TEMP: 'C:\\Temp', TMP: 'C:\\Tmp', ELECTRON_RUN_AS_NODE: '1' },
    extraEnvironment: { ...RUN_AS_NODE, FAKE_MODE: setup.mode ?? 'echo', FAKE_TEXT: setup.text ?? 'fake text', ...setup.extra },
    logger,
    ...setup.overrides,
  })
  started.push(reader)
  return reader
}

async function failureOf(work: Promise<unknown>): Promise<AppError> {
  try {
    await work
  } catch (error: unknown) {
    if (error instanceof AppError) return error
    throw error
  }
  throw new Error('expected a failure')
}

async function tmpEntries(): Promise<string[]> {
  try {
    return await readdir(tmpRoot)
  } catch {
    return []
  }
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

async function pidFrom(file: string): Promise<number> {
  let pid = Number.NaN
  await vi.waitFor(async () => {
    pid = Number(await readFile(file, 'utf8'))
    expect(pid).toBeGreaterThan(0)
  })
  return pid
}

async function expectDead(pid: number): Promise<void> {
  await vi.waitFor(() => expect(isAlive(pid)).toBe(false), { timeout: 5_000 })
}

interface Report {
  readonly args: string[]
  readonly cwd: string
  readonly env: Record<string, string>
  readonly cwdEntries: string[]
  readonly imageHex: string
}

async function reportOf(setup: Setup = {}): Promise<Report> {
  const result = await makeReader({ ...setup, mode: 'report' }).read({ png: PNG })
  return JSON.parse(result.text) as Report
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'handwriting-reader-'))
  readerFolder = join(root, 'reader')
  tmpRoot = join(root, 'reader-tmp')
  await mkdir(readerFolder, { recursive: true })
  logger = capturingLogger()
  started = []
})

afterEach(async () => {
  for (const reader of started) reader.shutdown()
  await rm(root, { recursive: true, force: true })
})

describe('a successful read', () => {
  it('returns the text the process wrote and how long it took', async () => {
    const result = await makeReader({ mode: 'echo_slow', text: 'Cheese Sambuso\n4 cups flour' }).read({ png: PNG })
    expect(result.text).toBe('Cheese Sambuso\n4 cups flour')
    expect(result.durationMs).toBeGreaterThanOrEqual(100)
    expect(result.durationMs).toBeLessThan(10_000)
  })

  it('removes the per-request folder afterwards', async () => {
    await makeReader().read({ png: PNG })
    expect(await tmpEntries()).toEqual([])
  })

  it('gives each read its own folder', async () => {
    const reader = makeReader({ mode: 'report' })
    const first = JSON.parse((await reader.read({ png: PNG })).text) as Report
    const second = JSON.parse((await reader.read({ png: PNG })).text) as Report
    expect(first.cwd).not.toBe(second.cwd)
  })

  it('does not hang on a stderr flood and does not return it', async () => {
    const result = await makeReader({ mode: 'stderr_flood', text: 'answer' }).read({ png: PNG })
    expect(result.text).toBe('answer')
  })

  it('closes stdin', async () => {
    expect((await makeReader({ mode: 'stdin' }).read({ png: PNG })).text).toBe('stdin closed')
  })

  it('normalizes CRLF and lone CR to LF', async () => {
    expect((await makeReader({ text: 'a\r\nb\rc\n' }).read({ png: PNG })).text).toBe('a\nb\nc\n')
  })

  it('returns an empty answer as an empty string', async () => {
    expect((await makeReader({ text: '' }).read({ png: PNG })).text).toBe('')
  })
})

describe('how the process is started', () => {
  it('runs in a per-request folder holding only the page image, with the exact PNG bytes', async () => {
    const report = await reportOf()
    expect(report.cwdEntries).toEqual(['page.png'])
    expect(report.imageHex).toBe(Buffer.from(PNG).toString('hex'))
    expect(report.cwd.startsWith(await realpath(tmpRoot))).toBe(true)
  })

  it('passes the model flags after the leading arguments, with every file path relative to the working folder', async () => {
    const report = await reportOf()
    const [model, projector, image] = [report.args[report.args.indexOf('-m') + 1], report.args[report.args.indexOf('--mmproj') + 1], report.args[report.args.indexOf('--image') + 1]]
    expect(report.args.slice(report.args.indexOf('-m'))).toEqual(['-m', model, '--mmproj', projector, '--image', image, '-p', 'Text Recognition:', '-c', '4608', '--temp', '0', '-n', '2048', '-t', '3'])
    for (const path of [model, projector, image]) expect(isAbsolute(path ?? '')).toBe(false)
    expect(resolve(report.cwd, model ?? '')).toBe(join(await realpath(readerFolder), READER_MODEL.name))
    expect(resolve(report.cwd, projector ?? '')).toBe(join(await realpath(readerFolder), READER_PROJECTOR.name))
    expect(resolve(report.cwd, image ?? '')).toBe(join(report.cwd, 'page.png'))
  })

  it('passes none of the flags the design dropped', async () => {
    const { args } = await reportOf()
    for (const flag of ['--log-disable', '--log-jsonl', '-ngl', '--no-mmproj-offload', '-fa']) expect(args).not.toContain(flag)
  })

  it('keeps a non-ASCII or spaced parent folder out of every argument', async () => {
    const parent = join(root, 'Jösé Ünïcode ✓ dir with space')
    const reader = join(parent, 'reader')
    const temporary = join(parent, 'tmp')
    await mkdir(reader, { recursive: true })
    const report = await reportOf({ overrides: { readerFolder: reader, tmpRoot: temporary } })
    for (const argument of report.args.slice(1)) expect(argument).toMatch(/^[\x20-\x7e]*$/)
    expect(report.args.join(' ')).not.toContain('dir with space')
  })

  it('resolves model files correctly when the reader folder is reached through a symlink', async () => {
    const link = join(root, 'link-to-reader')
    await symlink(readerFolder, link)
    const report = await reportOf({ overrides: { readerFolder: link } })
    const model = report.args[report.args.indexOf('-m') + 1] ?? ''
    expect(resolve(report.cwd, model)).toBe(join(await realpath(readerFolder), READER_MODEL.name))
  })

  it('uses the given thread count', async () => {
    const { args } = await reportOf({ overrides: { threads: 7 } })
    expect(args.at(-1)).toBe('7')
  })

  it('passes an allowlisted environment on macOS: PATH with the reader folder first, HOME, the Windows names that are set, and the extras', async () => {
    const { env } = await reportOf()
    expect(env['PATH']?.startsWith(`${readerFolder}${delimiter}/usr/bin:/bin`)).toBe(true)
    expect(env['HOME']).toBe('/home/someone')
    expect(env['SystemRoot']).toBe('C:\\Windows')
    expect(env['TEMP']).toBe('C:\\Temp')
    expect(env['FAKE_MODE']).toBe('report')
    expect(env).not.toHaveProperty('SECRET_TOKEN')
  })

  it('leaves HOME out on Windows', async () => {
    const { env } = await reportOf({ overrides: { platform: 'win32' } })
    expect(env).not.toHaveProperty('HOME')
    expect(env['windir']).toBe('C:\\Windows')
    expect(env['TMP']).toBe('C:\\Tmp')
    expect(env).not.toHaveProperty('SECRET_TOKEN')
  })

  it('puts only the reader folder in PATH when the environment has none', async () => {
    const { env } = await reportOf({ overrides: { environment: {} } })
    expect(env['PATH']).toBe(readerFolder)
  })
})

describe('decoding the output', () => {
  it('keeps multi-byte characters that arrive one byte at a time', async () => {
    const text = 'Crème brûlée €5 日本語 🍰'
    expect((await makeReader({ mode: 'split_bytes', text }).read({ png: PNG })).text).toBe(text)
  })

  it('joins a CRLF that is split across chunks into one line break', async () => {
    expect((await makeReader({ mode: 'split_bytes', text: 'a\r\nb' }).read({ png: PNG })).text).toBe('a\nb')
  })
})

describe('a stdout flood', () => {
  it('kills the process and returns the first 200,000 characters as a normal result', async () => {
    const pidFile = join(root, 'pid')
    const result = await makeReader({ mode: 'flood', text: 'x', extra: { FAKE_PIDFILE: pidFile } }).read({ png: PNG })
    expect(result.text).toBe('x'.repeat(200_000))
    await expectDead(await pidFrom(pidFile))
    expect(await tmpEntries()).toEqual([])
  })

  it('caps at 200,000 bytes, not characters, and drops a character cut in half', async () => {
    const result = await makeReader({ mode: 'flood', text: '€' }).read({ png: PNG })
    const withoutCutCharacter = result.text.replace(/\ufffd$/, '')
    expect(withoutCutCharacter).toBe('€'.repeat(withoutCutCharacter.length))
    expect(Buffer.byteLength(withoutCutCharacter)).toBeLessThanOrEqual(200_000)
    expect(Buffer.byteLength(withoutCutCharacter)).toBeGreaterThan(199_996)
  })

  it('does not cap output just under the limit', async () => {
    const text = 'y'.repeat(199_999)
    expect((await makeReader({ text }).read({ png: PNG })).text).toBe(text)
  })
})

describe('the deadline', () => {
  it('kills a process that is still running, fails with the too-slow error and cleans up', async () => {
    const pidFile = join(root, 'pid')
    const startedAt = performance.now()
    const error = await failureOf(makeReader({ mode: 'sleep', deadlineMs: 400, extra: { FAKE_PIDFILE: pidFile } }).read({ png: PNG }))
    expect(error.code).toBe('HANDWRITING_READER_TOO_SLOW')
    expect(performance.now() - startedAt).toBeLessThan(8_000)
    await expectDead(await pidFrom(pidFile))
    expect(await tmpEntries()).toEqual([])
  })

  it('does not mark the reader unavailable, so the next read still runs', async () => {
    const reader = makeReader({ mode: 'sleep', deadlineMs: 300 })
    await failureOf(reader.read({ png: PNG }))
    const second = await failureOf(reader.read({ png: PNG }))
    expect(second.code).toBe('HANDWRITING_READER_TOO_SLOW')
  })

  it('still ends a process that ignores SIGTERM', async () => {
    const pidFile = join(root, 'pid')
    const outcome = failureOf(makeReader({ mode: 'sleep_ignoring_sigterm', deadlineMs: 400, extra: { FAKE_PIDFILE: pidFile } }).read({ png: PNG }))
    const winner = await Promise.race([outcome.then(() => 'finished'), new Promise<string>((done) => setTimeout(() => done('hung'), 6_000))])
    const pid = await pidFrom(pidFile)
    if (isAlive(pid)) process.kill(pid, 'SIGKILL')
    expect(winner).toBe('finished')
  }, 20_000)
})

describe('failures of the process', () => {
  it('turns a non-zero exit into INTERNAL_ERROR with the exit code and none of the output', async () => {
    const error = await failureOf(makeReader({ mode: 'crash', text: 'Grandmother Mabel salted caramel', extra: { FAKE_EXIT: '3' } }).read({ png: PNG }))
    expect(error.code).toBe('INTERNAL_ERROR')
    expect(error.cause).toEqual({ exitCode: 3, signal: null })
    expect(JSON.stringify([error.message, error.cause, error.userMessage])).not.toContain('Mabel')
    expect(await tmpEntries()).toEqual([])
  })

  it('reports a process killed by a signal with the signal name', async () => {
    const error = await failureOf(makeReader({ mode: 'kill_self' }).read({ png: PNG }))
    expect(error.code).toBe('INTERNAL_ERROR')
    expect(error.cause).toEqual({ exitCode: null, signal: 'SIGKILL' })
  })

  it('does not mark the reader unavailable after an ordinary crash', async () => {
    const reader = makeReader({ mode: 'crash' })
    await failureOf(reader.read({ png: PNG }))
    expect((await failureOf(reader.read({ png: PNG }))).code).toBe('INTERNAL_ERROR')
    expect(logger.entries.filter((entry) => entry.message === 'handwriting reader cannot run')).toEqual([])
  })

  it('recovers after a crash: the next read on the same reader succeeds', async () => {
    const script = join(root, 'switch.mjs')
    await writeFile(script, `import { existsSync, writeFileSync } from 'node:fs'\nconst marker = ${JSON.stringify(join(root, 'marker'))}\nif (!existsSync(marker)) { writeFileSync(marker, '1'); process.exit(4) }\nprocess.stdout.write('second try')\n`)
    const reader = makeReader({ overrides: { leadingArgs: [script] } })
    expect((await failureOf(reader.read({ png: PNG }))).code).toBe('INTERNAL_ERROR')
    expect((await reader.read({ png: PNG })).text).toBe('second try')
  })
})

describe('a process that cannot be started', () => {
  it('fails with HANDWRITING_READER_UNAVAILABLE for a missing command and cleans up', async () => {
    const reader = makeReader({ overrides: { command: join(root, 'no-such-reader'), leadingArgs: [] } })
    const error = await failureOf(reader.read({ png: PNG }))
    expect(error.code).toBe('HANDWRITING_READER_UNAVAILABLE')
    expect(error.cause).toEqual({ code: 'ENOENT' })
    expect(await tmpEntries()).toEqual([])
  })

  it('fails with HANDWRITING_READER_UNAVAILABLE for a command that is not executable', async () => {
    const command = join(root, 'not-executable')
    await writeFile(command, '#!/bin/sh\necho hi\n')
    await chmod(command, 0o644)
    const error = await failureOf(makeReader({ overrides: { command, leadingArgs: [] } }).read({ png: PNG }))
    expect(error.code).toBe('HANDWRITING_READER_UNAVAILABLE')
    expect(error.cause).toEqual({ code: 'EACCES' })
  })

  it('stays unavailable for the rest of the session even if the command appears, and logs one warning with only the code', async () => {
    const command = join(root, 'appears-later')
    const reader = makeReader({ overrides: { command, leadingArgs: [FAKE_SCRIPT] } })
    await failureOf(reader.read({ png: PNG }))
    await symlink(process.execPath, command)
    expect((await failureOf(reader.read({ png: PNG }))).code).toBe('HANDWRITING_READER_UNAVAILABLE')
    expect((await failureOf(reader.read({ png: PNG }))).code).toBe('HANDWRITING_READER_UNAVAILABLE')
    const warnings = logger.entries.filter((entry) => entry.level === 'warn' && entry.message === 'handwriting reader cannot run')
    expect(warnings).toEqual([{ level: 'warn', message: 'handwriting reader cannot run', fields: { code: 'ENOENT' } }])
    expect(await tmpEntries()).toEqual([])
  })

  it('does not spawn at all once unavailable', async () => {
    const reader = makeReader({ overrides: { command: join(root, 'missing'), leadingArgs: [] } })
    await failureOf(reader.read({ png: PNG }))
    await rm(tmpRoot, { recursive: true, force: true })
    await failureOf(reader.read({ png: PNG }))
    expect(await tmpEntries()).toEqual([])
  })

  it('fails with a catalogue error that names no path when the temp folder cannot be made, and is not marked unavailable', async () => {
    await writeFile(tmpRoot, 'a file where the folder should be')
    const reader = makeReader()
    const error = await failureOf(reader.read({ png: PNG }))
    expect(error.code).toBe('INTERNAL_ERROR')
    expect(JSON.stringify([error.message, error.cause])).not.toContain(root)
    expect(logger.entries.filter((entry) => entry.message === 'handwriting reader cannot run')).toEqual([])
  })
})

describe('one process at a time', () => {
  const orderedScript = (logFile: string): string =>
    [
      "import { appendFileSync, readFileSync } from 'node:fs'",
      "const image = process.argv[process.argv.indexOf('--image') + 1]",
      'const label = String(readFileSync(image)[0])',
      `appendFileSync(${JSON.stringify(logFile)}, 'start ' + label + '\\n')`,
      'await new Promise((done) => setTimeout(done, 150))',
      `appendFileSync(${JSON.stringify(logFile)}, 'end ' + label + '\\n')`,
      'process.stdout.write(label)',
    ].join('\n')

  it('runs concurrent reads one after another in the order they were asked', async () => {
    const logFile = join(root, 'log')
    const script = join(root, 'ordered.mjs')
    await writeFile(script, orderedScript(logFile))
    const reader = makeReader({ overrides: { leadingArgs: [script] } })
    const results = await Promise.all([1, 2, 3].map((label) => reader.read({ png: new Uint8Array([label]) })))
    expect(results.map((result) => result.text)).toEqual(['1', '2', '3'])
    expect((await readFile(logFile, 'utf8')).trim().split('\n')).toEqual(['start 1', 'end 1', 'start 2', 'end 2', 'start 3', 'end 3'])
  })

  it('still runs the next read after one failed', async () => {
    const script = join(root, 'by-image.mjs')
    await writeFile(script, `import { readFileSync } from 'node:fs'\nconst image = process.argv[process.argv.indexOf('--image') + 1]\nif (readFileSync(image).length === 1) process.exit(5)\nprocess.stdout.write('ok')\n`)
    const reader = makeReader({ overrides: { leadingArgs: [script] } })
    const [first, second] = await Promise.allSettled([reader.read({ png: new Uint8Array([1]) }), reader.read({ png: PNG })])
    expect(first.status).toBe('rejected')
    expect(second).toMatchObject({ status: 'fulfilled', value: { text: 'ok' } })
  })
})

describe('shutdown', () => {
  it('kills the running process, ends the pending read with a failure and removes its folder', async () => {
    const pidFile = join(root, 'pid')
    const reader = makeReader({ mode: 'sleep', extra: { FAKE_PIDFILE: pidFile } })
    const pending = failureOf(reader.read({ png: PNG }))
    const pid = await pidFrom(pidFile)
    reader.shutdown()
    expect((await pending).code).toBe('INTERNAL_ERROR')
    await expectDead(pid)
    expect(await tmpEntries()).toEqual([])
  })

  it('does nothing when no process is running', () => {
    expect(() => makeReader().shutdown()).not.toThrow()
  })

  it('does not stop the next read from running', async () => {
    const reader = makeReader()
    reader.shutdown()
    expect((await reader.read({ png: PNG })).text).toBe('fake text')
  })
})

describe('logging', () => {
  it('never logs paths, the page, or the recognised text, even across failures', async () => {
    const reader = makeReader({ mode: 'crash', text: 'Grandmother Mabel salted caramel' })
    await failureOf(reader.read({ png: PNG }))
    await failureOf(makeReader({ overrides: { command: join(root, 'missing'), leadingArgs: [] } }).read({ png: PNG }))
    const logged = JSON.stringify(logger.entries)
    expect(logged).not.toContain(root)
    expect(logged).not.toContain('Mabel')
    expect(logged).not.toContain('page.png')
  })
})

describe('handwritingThreads', () => {
  it.each([
    [0, 1],
    [1, 1],
    [2, 1],
    [3, 1],
    [4, 2],
    [8, 4],
    [16, 8],
    [17, 8],
    [64, 8],
  ])('uses %s processors as %s threads', (processors, threads) => {
    expect(handwritingThreads(processors)).toBe(threads)
  })
})

describe('UNAVAILABLE_HANDWRITING_PROCESS', () => {
  it('fails every read with HANDWRITING_READER_UNAVAILABLE and shuts down quietly', async () => {
    expect((await failureOf(UNAVAILABLE_HANDWRITING_PROCESS.read({ png: PNG }))).code).toBe('HANDWRITING_READER_UNAVAILABLE')
    expect(() => UNAVAILABLE_HANDWRITING_PROCESS.shutdown()).not.toThrow()
  })
})
