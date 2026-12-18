import { join } from 'node:path'

/** The picture folders: stored pictures in the root, with staged beside them on the same volume so a promote is a rename. */
export interface ImageFolders {
  readonly stored: string
  readonly staged: string
}

export function imageFoldersUnder(userData: string): ImageFolders {
  const stored = join(userData, 'images')
  return { stored, staged: join(stored, 'staged') }
}
