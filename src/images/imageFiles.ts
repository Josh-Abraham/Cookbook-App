import { imageIdSchema } from '../domain/ids'
import type { ImageId } from '../domain/ids'

const EXTENSION = '.jpg'

/** The one place that knows a picture's file name: its id plus .jpg. */
export function imageFileName(id: ImageId): string {
  return `${id}${EXTENSION}`
}

/** The id inside a stored file name, or null when the name is not <uuid>.jpg. */
export function imageIdOfFileName(fileName: string): ImageId | null {
  if (!fileName.endsWith(EXTENSION)) return null
  const id = imageIdSchema.safeParse(fileName.slice(0, -EXTENSION.length))
  return id.success ? id.data : null
}
