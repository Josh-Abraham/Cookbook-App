import type { ImageId } from '../../images'
import type { StagedPicture } from '../importOutcome'
import { imageUrlOf } from '../../images'

export function stagedPictureOf(token: ImageId): StagedPicture {
  return { token, imageUrl: imageUrlOf('staged', token) }
}
