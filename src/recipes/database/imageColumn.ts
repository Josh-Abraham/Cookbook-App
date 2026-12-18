import { imageFileName, imageIdOfFileName } from '../../images'
import type { ImageId } from '../../images'

/** A column value that is not a valid picture name reads as no picture, so one bad row cannot stop the library loading; the next save overwrites it. */
export function imageOfColumn(fileName: string | null): ImageId | null {
  return fileName === null ? null : imageIdOfFileName(fileName)
}

export function columnOfImage(image: ImageId | null): string | null {
  return image === null ? null : imageFileName(image)
}
