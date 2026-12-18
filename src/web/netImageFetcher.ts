import type { ImportUrl } from '../domain/importUrl'
import type { ImageFetcher, ImageFetchResult } from '../images/imageFetcher'
import type { Logger } from '../logger/logger'
import { serializeError } from '../logger/serializeError'
import { isPublicWebAddress } from './webAddress'

export interface NetImageFetcherOptions {
  /** The import partition's session.fetch. */
  readonly fetch: (url: string, init: RequestInit) => Promise<Response>
  readonly clearSession: () => Promise<void>
  readonly logger: Logger
  readonly deadlineMs: number
  readonly maxBytes: number
  readonly maxRedirects: number
}

const REDIRECT_STATUSES: ReadonlySet<number> = new Set([301, 302, 303, 307, 308])

const failed = (failure: Extract<ImageFetchResult, { ok: false }>['failure']): ImageFetchResult => ({ ok: false, failure })

async function readCapped(response: Response, maxBytes: number): Promise<Uint8Array | 'too_large'> {
  const declared = Number(response.headers.get('content-length'))
  if (Number.isFinite(declared) && declared > maxBytes) return 'too_large'
  const chunks: Uint8Array[] = []
  let total = 0
  const reader = response.body?.getReader()
  while (reader !== undefined) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.length
    if (total > maxBytes) {
      await reader.cancel()
      return 'too_large'
    }
    chunks.push(value)
  }
  return Buffer.concat(chunks)
}

/** Downloads a picture through the import session: every hop is checked, redirects are followed by hand, the body is capped and the whole download has one deadline. */
export function createNetImageFetcher(options: NetImageFetcherOptions): ImageFetcher {
  const download = async (start: ImportUrl, signal: AbortSignal): Promise<ImageFetchResult> => {
    let address: string = start
    for (let redirects = 0; ; redirects += 1) {
      if (!isPublicWebAddress(address)) return failed('blocked_address')
      const response = await options.fetch(address, { redirect: 'manual', credentials: 'omit', referrerPolicy: 'no-referrer', signal })
      if (REDIRECT_STATUSES.has(response.status)) {
        await response.body?.cancel()
        const location = response.headers.get('location')
        if (location === null || !URL.canParse(location, address)) return failed('bad_redirect')
        if (redirects >= options.maxRedirects) return failed('too_many_redirects')
        address = new URL(location, address).href
        continue
      }
      if (!response.ok) {
        await response.body?.cancel()
        return failed('bad_status')
      }
      const bytes = await readCapped(response, options.maxBytes)
      return bytes === 'too_large' ? failed('too_large') : { ok: true, bytes }
    }
  }

  const clearSession = async (): Promise<void> => {
    try {
      await options.clearSession()
    } catch (error: unknown) {
      options.logger.warn('import session cleanup failed', { cause: serializeError(error) })
    }
  }

  return {
    async fetch(url) {
      const controller = new AbortController()
      let timedOut = false
      const timer = setTimeout(() => {
        timedOut = true
        controller.abort()
      }, options.deadlineMs)
      try {
        return await download(url, controller.signal)
      } catch {
        return failed(timedOut ? 'timeout' : 'network')
      } finally {
        clearTimeout(timer)
        await clearSession()
      }
    },
  }
}
