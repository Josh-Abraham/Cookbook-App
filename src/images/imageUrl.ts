import type { ImageId } from '../domain/ids'

export const IMAGE_SCHEME = 'cookbook-image'

export type ImageHost = 'recipe' | 'staged'

/** The address the renderer shows a picture from; an opaque id, never a path. */
export function imageUrlOf(host: ImageHost, id: ImageId): string {
  return `${IMAGE_SCHEME}://${host}/${id}`
}
