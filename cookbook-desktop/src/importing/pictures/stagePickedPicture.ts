import type { FilePicker } from '../files/filePicker'
import type { FileReader } from '../files/fileReader'
import { errorOfImageFileFailure } from '../photos/imageUnreadable'
import type { StagedPicture } from '../importOutcome'
import { stagedPictureOf } from './stagedPicture'
import type { ImageStager } from './imageStager'
import { IMAGE_LIMITS } from './imageLimits'

export interface StagePickedPictureOptions {
  readonly picker: FilePicker
  readonly reader: FileReader
  readonly stager: ImageStager
}

/** Asks for one picture file and stages it; null when the user cancels. */
export async function stagePickedPicture(options: StagePickedPictureOptions): Promise<StagedPicture | null> {
  const file = await options.picker.pickPicture()
  if (file === null) return null
  const read = await options.reader.read(file, IMAGE_LIMITS.maxBytes)
  if (!read.ok) throw errorOfImageFileFailure(read)
  return stagedPictureOf(await options.stager.stage(read.bytes))
}
