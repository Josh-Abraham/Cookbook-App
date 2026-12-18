import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { imageIdSchema } from '../images/imageId'
import { imageFileName } from '../images/imageFiles'
import type { ImageHost } from '../images/imageUrl'
import type { ImageFolders } from '../images/imageFolders'

const NOT_FOUND_STATUS = 404

function notFound(): Response {
  return new Response(null, { status: NOT_FOUND_STATUS })
}

function folderOf(host: string, folders: ImageFolders): string | null {
  const known: Readonly<Record<ImageHost, string>> = { recipe: folders.stored, staged: folders.staged }
  return host === 'recipe' || host === 'staged' ? known[host] : null
}

/** Serves cookbook-image://recipe/<id> and cookbook-image://staged/<id> as JPEG. The path is built only from a validated id; anything else is a 404. */
export function createImageProtocolHandler(folders: ImageFolders): (request: Request) => Promise<Response> {
  return async (request) => {
    if (!URL.canParse(request.url) || /[?#]/.test(request.url)) return notFound()
    const url = new URL(request.url)
    const folder = folderOf(url.hostname, folders)
    const segment = url.pathname.split('/')
    const idText = segment.length === 2 ? segment[1] : undefined
    if (folder === null || idText === undefined) return notFound()
    const id = imageIdSchema.safeParse(idText)
    if (!id.success) return notFound()
    try {
      const bytes = await readFile(join(folder, imageFileName(id.data)))
      return new Response(bytes, { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store' } })
    } catch {
      return notFound()
    }
  }
}
