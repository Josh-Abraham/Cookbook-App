import type { ImageId } from '../domain/ids'
import type { StagedPicture } from '../domain/importOutcome'
import { imageUrlOf } from './imageUrl'

export function stagedPictureOf(token: ImageId): StagedPicture {
  return { token, imageUrl: imageUrlOf('staged', token) }
}
