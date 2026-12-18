import type { ImportUrl } from '../domain/importUrl'

export type ImageFetchFailure = 'blocked_address' | 'too_many_redirects' | 'bad_redirect' | 'bad_status' | 'too_large' | 'timeout' | 'network'

export type ImageFetchResult =
  | { readonly ok: true; readonly bytes: Uint8Array }
  | { readonly ok: false; readonly failure: ImageFetchFailure }

/** Downloads one remote picture; failures are plain data because a missing picture never fails an import. */
export interface ImageFetcher {
  fetch(url: ImportUrl): Promise<ImageFetchResult>
}
