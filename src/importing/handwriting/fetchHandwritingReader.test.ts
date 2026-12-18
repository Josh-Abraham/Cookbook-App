import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, linkSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { archiveUrl, READER_MODEL, READER_MODEL_FILES, READER_PLATFORMS, READER_PROJECTOR, vendorDownloadsFolder, vendorReaderFolder } from './readerManifest'

const REAL_ROOT = join(import.meta.dirname, '..', '..', '..')
const REAL_DOWNLOADS = vendorDownloadsFolder(REAL_ROOT)
const SLOW = 180_000

let root: string
let fetchLog: string
let preload: string

interface Outcome {
  readonly status: number | null
  readonly output: string
  readonly requested: string[]
}

function run(args: ReadonlyArray<string>, fetchMode: 'garbage' | 'forbidden'): Outcome {
  const result = spawnSync(process.execPath, ['--import', preload, join(root, 'scripts', 'fetchHandwritingReader.mjs'), ...args], {
    cwd: root,
    encoding: 'utf8',
    timeout: 150_000,
    env: { PATH: process.env['PATH'] ?? '', ELECTRON_RUN_AS_NODE: '1', FETCH_LOG: fetchLog, FETCH_MODE: fetchMode },
  })
  const requested = existsSync(fetchLog) ? readFileSync(fetchLog, 'utf8').split('\n').filter((line) => line !== '') : []
  return { status: result.status, output: `${result.stdout}${result.stderr}`, requested }
}

function seedDownloads(names: ReadonlyArray<string>): boolean {
  const downloads = vendorDownloadsFolder(root)
  mkdirSync(downloads, { recursive: true })
  for (const name of names) {
    const source = join(REAL_DOWNLOADS, name)
    if (!existsSync(source)) {
      console.log(`skipped: ${name} is not in the real downloads cache`)
      return false
    }
    try {
      linkSync(source, join(downloads, name))
    } catch {
      console.log('skipped: cannot hard-link the cached downloads into a temporary project')
      return false
    }
  }
  return true
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'reader-fetch-'))
  mkdirSync(join(root, 'scripts'))
  mkdirSync(join(root, 'src', 'importing', 'handwriting'), { recursive: true })
  copyFileSync(join(REAL_ROOT, 'scripts', 'fetchHandwritingReader.mjs'), join(root, 'scripts', 'fetchHandwritingReader.mjs'))
  copyFileSync(join(REAL_ROOT, 'src', 'importing', 'handwriting', 'readerManifest.ts'), join(root, 'src', 'importing', 'handwriting', 'readerManifest.ts'))
  fetchLog = join(root, 'fetch.log')
  preload = join(root, 'preload.mjs')
  writeFileSync(
    preload,
    [
      "import { appendFileSync } from 'node:fs'",
      'globalThis.fetch = async (url) => {',
      '  appendFileSync(process.env.FETCH_LOG, `${url}\\n`)',
      "  if (process.env.FETCH_MODE === 'garbage') return new Response('garbage that is not the pinned file')",
      "  throw new Error('network is not allowed in this test')",
      '}',
    ].join('\n'),
  )
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

describe('npm run reader:fetch', () => {
  it('refuses an unknown platform without any request', () => {
    const outcome = run(['--platform', 'plan9-mips'], 'forbidden')
    expect(outcome.status).not.toBe(0)
    expect(outcome.output).toContain('darwin-arm64')
    expect(outcome.output).toContain('win32-x64')
    expect(outcome.requested).toEqual([])
  })

  it('fetches only the pinned URL, and a download that does not match its sha256 is deleted and exits non-zero', () => {
    const outcome = run(['--platform', 'win32-x64'], 'garbage')
    expect(outcome.status).not.toBe(0)
    expect(outcome.output).toContain('does not match its pinned sha256')
    expect(outcome.requested).toEqual([archiveUrl(READER_PLATFORMS['win32-x64'])])
    expect(readdirSync(vendorDownloadsFolder(root))).toEqual([])
    expect(existsSync(vendorReaderFolder(root, 'win32-x64'))).toBe(false)
    expect(existsSync(`${vendorReaderFolder(root, 'win32-x64')}.staging`)).toBe(false)
  })

  it('does not trust a cached file whose sha256 differs: it asks for the pinned URL again and rejects the new bytes', () => {
    const downloads = vendorDownloadsFolder(root)
    mkdirSync(downloads, { recursive: true })
    writeFileSync(join(downloads, READER_PLATFORMS['win32-x64'].archive), 'a truncated earlier download')
    const outcome = run(['--platform', 'win32-x64'], 'garbage')
    expect(outcome.status).not.toBe(0)
    expect(outcome.requested).toEqual([archiveUrl(READER_PLATFORMS['win32-x64'])])
    expect(readdirSync(downloads).filter((name) => name.endsWith('.part'))).toEqual([])
  })

  it('lays out the Windows reader from verified cached downloads with no request, executable at the folder root', () => {
    if (!seedDownloads([READER_PLATFORMS['win32-x64'].archive, READER_MODEL.name, READER_PROJECTOR.name])) return
    const outcome = run(['--platform', 'win32-x64'], 'forbidden')
    expect(outcome.output).toContain('using cached')
    expect(outcome.status).toBe(0)
    expect(outcome.requested).toEqual([])
    const folder = vendorReaderFolder(root, 'win32-x64')
    expect(statSync(join(folder, READER_PLATFORMS['win32-x64'].executable)).size).toBe(READER_PLATFORMS['win32-x64'].executableBytes)
    for (const model of READER_MODEL_FILES) expect(statSync(join(folder, model.name)).size).toBe(model.bytes)
    expect(existsSync(`${folder}.staging`)).toBe(false)
  }, SLOW)

  it('lays out the current platform from cached downloads, smoke-tests it, and a second run is a no-op that touches nothing', () => {
    const id = process.platform === 'darwin' && process.arch === 'arm64' ? 'darwin-arm64' : null
    if (id === null) {
      console.log('skipped: the smoke-tested layout is only exercised on macOS arm64 here')
      return
    }
    if (!seedDownloads([READER_PLATFORMS[id].archive, READER_MODEL.name, READER_PROJECTOR.name])) return
    const first = run([], 'forbidden')
    expect(first.status).toBe(0)
    expect(first.requested).toEqual([])
    const folder = vendorReaderFolder(root, id)
    const executable = join(folder, READER_PLATFORMS[id].executable)
    expect(statSync(executable).size).toBe(READER_PLATFORMS[id].executableBytes)
    const before = statSync(executable)
    const second = run([], 'forbidden')
    expect(second.status).toBe(0)
    expect(second.output).toContain('already in place')
    expect(second.requested).toEqual([])
    expect(statSync(executable).ino).toBe(before.ino)
    expect(readFileSync(join(folder, READER_MODEL.name)).subarray(0, 4).toString('latin1')).toBe('GGUF')
  }, SLOW)
})
