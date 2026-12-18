import type { ImageId } from '../domain/ids'
import { assertImportablePhoto } from '../import/ocr/photoCheck'
import type { ImageReencoder } from './imageReencoder'
import type { ImageStore } from './imageStore'

/** Turns untrusted picture bytes into a staged, re-encoded JPEG; never decodes in the main process. */
export interface ImageStager {
  stage(bytes: Uint8Array): Promise<ImageId>
}

export interface ImageStagerOptions {
  readonly reencoder: ImageReencoder
  readonly store: ImageStore
}

export function createImageStager(options: ImageStagerOptions): ImageStager {
  return {
    async stage(bytes) {
      assertImportablePhoto(bytes)
      return options.store.stage(await options.reencoder.reencode(bytes))
    },
  }
}
