import { join } from 'node:path'
import { platformIdOf, READER_PLATFORMS, vendorReaderFolder } from './readerManifest'
import type { ReaderPlatform, ReaderPlatformId } from './readerManifest'

export interface ReaderPlace {
  readonly isPackaged: boolean
  readonly resourcesPath: string
  readonly projectRoot: string
  readonly platform: string
  readonly arch: string
}

export interface ReaderLocation {
  readonly folder: string
  readonly platformId: ReaderPlatformId
  readonly platform: ReaderPlatform
  readonly executable: string
}

/** The folder the reader ships in: inside the installed app when packaged, the build script's vendor folder otherwise. Null on a platform with no pinned reader. */
export function locateReader(place: ReaderPlace): ReaderLocation | null {
  const platformId = platformIdOf(place.platform, place.arch)
  if (platformId === null) return null
  const platform = READER_PLATFORMS[platformId]
  const folder = place.isPackaged ? join(place.resourcesPath, 'handwriting-reader') : vendorReaderFolder(place.projectRoot, platformId)
  return { folder, platformId, platform, executable: join(folder, platform.executable) }
}
