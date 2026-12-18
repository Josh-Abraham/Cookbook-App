import { z } from 'zod'

export const IMAGE_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

export const imageIdSchema = z.string().regex(IMAGE_ID_PATTERN).brand<'ImageId'>()

export type ImageId = z.infer<typeof imageIdSchema>

export function parseImageId(value: unknown): ImageId {
  return imageIdSchema.parse(value)
}
