import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { isAbsolute, join, sep } from 'node:path'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { tesseractOptions } from './tesseractOptions'

const resolveInstalled = createRequire(import.meta.url).resolve

const URL_SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i

describe('tesseractOptions with the installed packages', () => {
  const options = tesseractOptions(resolveInstalled)

  it('has no option value that is an http(s) URL, or any URL at all', () => {
    for (const value of Object.values(options)) {
      expect(String(value)).not.toMatch(/^https?:/i)
      expect(String(value)).not.toMatch(URL_SCHEME)
    }
  })

  it('never caches to IndexedDB or disk', () => {
    expect(options.cacheMethod).toBe('none')
  })

  it('points the language path at the absolute 4.0.0_best_int folder of @tesseract.js-data/eng, where the gzipped data is', () => {
    expect(isAbsolute(options.langPath)).toBe(true)
    expect(options.langPath.split(sep).slice(-3)).toEqual(['@tesseract.js-data', 'eng', '4.0.0_best_int'])
    expect(existsSync(join(options.langPath, 'eng.traineddata.gz'))).toBe(true)
    expect(options.gzip).toBe(true)
  })

  it('points the core and worker at files that exist, as absolute paths', () => {
    expect(isAbsolute(options.corePath)).toBe(true)
    expect(existsSync(join(options.corePath, 'tesseract-core-lstm.wasm'))).toBe(true)
    expect(isAbsolute(options.workerPath)).toBe(true)
    expect(existsSync(options.workerPath)).toBe(true)
  })
})

describe('tesseractOptions resolves from the given resolver, not from a hardcoded location', () => {
  it('builds every path from what the resolver returns', () => {
    const options = tesseractOptions((specifier) => `/somewhere/${specifier}`)
    expect(options.langPath).toBe('/somewhere/@tesseract.js-data/eng/4.0.0_best_int')
    expect(options.corePath).toBe('/somewhere/tesseract.js-core')
    expect(options.workerPath).toBe('/somewhere/tesseract.js/src/worker-script/node/index.js')
    expect(JSON.stringify(options)).not.toContain('node_modules')
  })
})

describe('the packages OCR needs at runtime', () => {
  const manifest = z
    .object({ dependencies: z.record(z.string(), z.string()), devDependencies: z.record(z.string(), z.string()).optional() })
    .parse(JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')))

  it.each(['tesseract.js', 'tesseract.js-core', '@tesseract.js-data/eng', 'pdfjs-dist', '@napi-rs/canvas'])('lists %s under dependencies, pinned for the OCR engine and its data', (name) => {
    expect(manifest.dependencies).toHaveProperty([name])
    expect(manifest.devDependencies ?? {}).not.toHaveProperty([name])
  })

  it('pins the engine, its data and the canvas to exact versions', () => {
    for (const name of ['tesseract.js', '@tesseract.js-data/eng', '@napi-rs/canvas']) expect(manifest.dependencies[name]).toMatch(/^\d+\.\d+\.\d+$/)
  })
})
