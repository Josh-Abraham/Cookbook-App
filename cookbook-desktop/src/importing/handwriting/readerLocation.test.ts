import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { locateReader } from './readerLocation'
import type { ReaderPlace } from './readerLocation'

const place = (overrides: Partial<ReaderPlace> = {}): ReaderPlace => ({
  isPackaged: false,
  resourcesPath: '/Applications/Cookbook.app/Contents/Resources',
  projectRoot: '/work/cookbook-desktop',
  platform: 'darwin',
  arch: 'arm64',
  ...overrides,
})

describe('locateReader', () => {
  it('finds the reader in resources when packaged, ignoring the project root', () => {
    expect(locateReader(place({ isPackaged: true }))).toMatchObject({
      folder: join('/Applications/Cookbook.app/Contents/Resources', 'handwriting-reader'),
      platformId: 'darwin-arm64',
      executable: join('/Applications/Cookbook.app/Contents/Resources', 'handwriting-reader', 'llama-mtmd-cli'),
    })
  })

  it('finds the reader in the vendor folder for the platform when not packaged, ignoring resources', () => {
    expect(locateReader(place())).toMatchObject({
      folder: join('/work/cookbook-desktop', 'vendor', 'handwriting-reader', 'darwin-arm64'),
      executable: join('/work/cookbook-desktop', 'vendor', 'handwriting-reader', 'darwin-arm64', 'llama-mtmd-cli'),
    })
  })

  it('uses the Windows executable name on win32-x64, packaged or not', () => {
    expect(locateReader(place({ platform: 'win32', arch: 'x64' }))?.executable).toBe(join('/work/cookbook-desktop', 'vendor', 'handwriting-reader', 'win32-x64', 'llama-mtmd-cli.exe'))
    expect(locateReader(place({ platform: 'win32', arch: 'x64', isPackaged: true }))?.executable.endsWith('llama-mtmd-cli.exe')).toBe(true)
  })

  it.each([
    ['linux', 'x64'],
    ['darwin', 'x64'],
    ['win32', 'arm64'],
  ])('is null on %s/%s, packaged or not', (platform, arch) => {
    expect(locateReader(place({ platform, arch }))).toBeNull()
    expect(locateReader(place({ platform, arch, isPackaged: true }))).toBeNull()
  })
})
