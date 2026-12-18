import type { ImageId } from '../domain/ids'

/** Where a promote found the picture: moved just now, or already stored by an earlier attempt. */
export type PromoteResult = 'promoted' | 'already_promoted'

export interface CleanupSummary {
  readonly stagedCleared: number
  readonly deleted: number
}

/** Where pictures live on disk. Failures are catalogue errors; no path ever leaves the adapter. */
export interface ImageStore {
  /** Writes re-encoded JPEG bytes to the staging area and returns the opaque token. */
  stage(bytes: Uint8Array): Promise<ImageId>
  /** Moves a staged picture into storage; RECIPE_IMAGE_INVALID when it is neither staged nor already stored. */
  promote(token: ImageId): Promise<PromoteResult>
  remove(imageId: ImageId): Promise<void>
  /** Empties staging, deletes stored pictures no recipe references. A null list means references are unknown, so nothing is deleted. */
  cleanup(referenced: ReadonlySet<ImageId> | null): Promise<CleanupSummary>
}
