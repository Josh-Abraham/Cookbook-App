import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { archiveUrl, GGUF_MAGIC, modelFileUrl, platformIdOf, READER_MODEL, READER_MODEL_FILES, READER_PLATFORMS, READER_PROJECTOR, vendorDownloadsFolder, vendorReaderFolder } from './readerManifest'

const PROJECT_ROOT = join(import.meta.dirname, '..', '..', '..')

describe('the pinned artifacts', () => {
  it('pins llama.cpp b13435 for macOS arm64 and Windows x64 with their sha256', () => {
    expect(READER_PLATFORMS['darwin-arm64']).toMatchObject({
      archive: 'llama-b13435-bin-macos-arm64.tar.gz',
      sha256: 'b8fc9481304339d3cc5f65765c15a586ac23685a889e7f1c0d72a2e3218240b4',
      executable: 'llama-mtmd-cli',
    })
    expect(READER_PLATFORMS['win32-x64']).toMatchObject({
      archive: 'llama-b13435-bin-win-cpu-x64.zip',
      sha256: '370cb8d2d0c1735a5fb83eec6d4a6916f39566b9fbb864baee9f0d409b47189c',
      executable: 'llama-mtmd-cli.exe',
    })
  })

  it('pins both model files with size and sha256', () => {
    expect(READER_MODEL).toEqual({ name: 'GLM-OCR-Q8_0.gguf', bytes: 950_433_408, sha256: '45bc244a6446aff850521dc41f18bc8d7105ad5f0c2c8c28af04e7cc4f4d50b1' })
    expect(READER_PROJECTOR).toEqual({ name: 'mmproj-GLM-OCR-Q8_0.gguf', bytes: 484_403_648, sha256: '9c4b58e33e316ed142eb5dcb41abec3844d3e6e5dc361ffb782c3fa9d175141f' })
    expect(READER_MODEL_FILES).toEqual([READER_MODEL, READER_PROJECTOR])
  })

  it('uses the GGUF magic', () => {
    expect(GGUF_MAGIC).toBe('GGUF')
  })
})

describe('download URLs', () => {
  it('builds the runtime URLs from the release tag and archive name', () => {
    expect(archiveUrl(READER_PLATFORMS['darwin-arm64'])).toBe('https://github.com/ggml-org/llama.cpp/releases/download/b13435/llama-b13435-bin-macos-arm64.tar.gz')
    expect(archiveUrl(READER_PLATFORMS['win32-x64'])).toBe('https://github.com/ggml-org/llama.cpp/releases/download/b13435/llama-b13435-bin-win-cpu-x64.zip')
  })

  it('builds the model URLs from the file names', () => {
    expect(modelFileUrl(READER_MODEL)).toBe('https://huggingface.co/ggml-org/GLM-OCR-GGUF/resolve/main/GLM-OCR-Q8_0.gguf')
    expect(modelFileUrl(READER_PROJECTOR)).toBe('https://huggingface.co/ggml-org/GLM-OCR-GGUF/resolve/main/mmproj-GLM-OCR-Q8_0.gguf')
  })
})

describe('platformIdOf', () => {
  it.each([
    ['darwin', 'arm64', 'darwin-arm64'],
    ['win32', 'x64', 'win32-x64'],
    ['darwin', 'x64', null],
    ['win32', 'arm64', null],
    ['linux', 'x64', null],
    ['', '', null],
    ['constructor', 'x', null],
    ['__proto__', '', null],
  ])('maps %s/%s to %s', (platform, arch, expected) => {
    expect(platformIdOf(platform, arch)).toBe(expected)
  })
})

describe('vendor folders', () => {
  it('lays the reader out per platform and keeps downloads beside it', () => {
    expect(vendorReaderFolder('/app', 'win32-x64')).toBe(join('/app', 'vendor', 'handwriting-reader', 'win32-x64'))
    expect(vendorDownloadsFolder('/app')).toBe(join('/app', 'vendor', 'handwriting-reader', 'downloads'))
  })
})

describe('nothing else hardcodes the pins', () => {
  function sourceFiles(directory: string): string[] {
    return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
      const path = join(directory, entry.name)
      if (entry.isDirectory()) return entry.name === 'fixtures' ? [] : sourceFiles(path)
      return /\.(ts|tsx|mjs)$/.test(entry.name) && !entry.name.endsWith('.test.ts') ? [path] : []
    })
  }

  it('keeps the release tag, hashes, model names and hosts in the manifest only', () => {
    const forbidden = [/b13435/, /[0-9a-f]{64}/, /GLM-OCR-Q8_0/, /huggingface\.co/, /github\.com\/ggml-org/, /950_?433_?408/, /484_?403_?648/]
    const offenders = [...sourceFiles(join(PROJECT_ROOT, 'src')), ...sourceFiles(join(PROJECT_ROOT, 'scripts'))]
      .filter((file) => !file.endsWith(join('handwriting', 'readerManifest.ts')))
      .filter((file) => forbidden.some((pattern) => pattern.test(readFileSync(file, 'utf8'))))
    expect(offenders).toEqual([])
  })
})

describe('the pinned executable sizes against the fetched reader', () => {
  const platforms = [
    ['darwin-arm64', READER_PLATFORMS['darwin-arm64']],
    ['win32-x64', READER_PLATFORMS['win32-x64']],
  ] as const

  it.each(platforms)('%s executableBytes matches the vendor file when it is present', (id, platform) => {
    const file = join(vendorReaderFolder(PROJECT_ROOT, id), platform.executable)
    let size: number
    try {
      size = statSync(file).size
    } catch {
      console.log(`skipped: no vendor reader for ${id}`)
      return
    }
    expect(size).toBe(platform.executableBytes)
  })
})
