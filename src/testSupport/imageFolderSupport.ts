import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseImageId } from '../domain/ids'
import type { ImageId } from '../domain/ids'
import { imageFileName } from '../images/imageFiles'
import { imageFoldersUnder } from '../storage/imageFolders'
import type { ImageFolders } from '../storage/imageFolders'
import { makeTempDirectory } from './fixtures'
import type { TempDirectory } from './fixtures'

export function imageIdNumbered(number: number): ImageId {
  return parseImageId(`${number.toString(16).padStart(8, '0')}-0000-4000-8000-000000000000`)
}

export interface ImageSandbox {
  readonly directory: TempDirectory
  readonly folders: ImageFolders
  put(folder: keyof ImageFolders, id: ImageId, bytes?: Uint8Array): string
  has(folder: keyof ImageFolders, id: ImageId): boolean
}

/** A real temporary user-data folder laid out like the app's picture folders. */
export function imageSandbox(): ImageSandbox {
  const directory = makeTempDirectory()
  const folders = imageFoldersUnder(directory.path)
  return {
    directory,
    folders,
    put(folder, id, bytes = new Uint8Array([1, 2, 3])) {
      mkdirSync(folders[folder], { recursive: true })
      const path = join(folders[folder], imageFileName(id))
      writeFileSync(path, bytes)
      return path
    },
    has: (folder, id) => existsSync(join(folders[folder], imageFileName(id))),
  }
}
