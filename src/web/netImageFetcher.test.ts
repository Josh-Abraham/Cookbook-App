import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { importUrlSchema } from '../domain/importUrl'
import type { ImageFetchResult } from '../images/imageFetcher'
import { capturingLogger } from '../testSupport/fixtures'
import type { CapturingLogger } from '../testSupport/fixtures'
import { createNetImageFetcher } from './netImageFetcher'

const MAX_BYTES = 10
const DEADLINE_MS = 15_000
const START = importUrlSchema.parse('https://cdn.example.com/a/pic.jpg?token=secret')
const BYTES = new Uint8Array([1, 2, 3, 4])

interface Call {
  readonly url: string
  readonly init: RequestInit
}

type Step = (call: Call) => Response | Promise<Response>

let logger: CapturingLogger
let calls: Call[]
let events: string[]
let clearFails: boolean

beforeEach(() => {
  logger = capturingLogger()
  calls = []
  events = []
  clearFails = false
})
afterEach(() => {
  vi.useRealTimers()
})

function fetcherOver(steps: readonly Step[], maxRedirects = 5) {
  let index = 0
  return createNetImageFetcher({
    fetch: (url, init) => {
      const call = { url, init }
      calls.push(call)
      events.push('fetch')
      const step = steps[Math.min(index, steps.length - 1)]
      index += 1
      if (step === undefined) return Promise.reject(new Error('no step'))
      return Promise.resolve(step(call))
    },
    clearSession: () => {
      events.push('clear')
      return clearFails ? Promise.reject(new Error('cannot clear /Users/x/Library')) : Promise.resolve()
    },
    logger,
    deadlineMs: DEADLINE_MS,
    maxBytes: MAX_BYTES,
    maxRedirects,
  })
}

const ok = (body: Uint8Array<ArrayBuffer> = BYTES, headers: Record<string, string> = {}): Step => () => new Response(body, { status: 200, headers })
const redirectTo = (location: string, status = 302): Step => () => new Response(null, { status, headers: { location } })

function bodyOf(chunks: ReadonlyArray<{ readonly atMs: number; readonly bytes: Uint8Array }>, signal: AbortSignal | null | undefined, onCancel?: () => void): ReadableStream<Uint8Array> {
  let open = true
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) setTimeout(() => open && controller.enqueue(chunk.bytes), chunk.atMs)
      signal?.addEventListener('abort', () => open && controller.error(new DOMException('aborted', 'AbortError')))
    },
    cancel() {
      open = false
      onCancel?.()
    },
  })
}

async function bytesOf(result: Promise<ImageFetchResult>): Promise<number[] | string> {
  const resolved = await result
  return resolved.ok ? [...resolved.bytes] : resolved.failure
}

function fetched(fetcher: ReturnType<typeof fetcherOver>, url = START): Promise<ImageFetchResult> {
  return fetcher.fetch(url)
}

describe('downloading', () => {
  it('returns the body bytes', async () => {
    expect(await bytesOf(fetched(fetcherOver([ok()])))).toEqual([...BYTES])
  })

  it('sends credentials omit, no-referrer, manual redirects and an abort signal on every hop', async () => {
    await fetched(fetcherOver([redirectTo('/b.jpg'), redirectTo('https://other.example.org/c.jpg'), ok()]))
    expect(calls).toHaveLength(3)
    for (const call of calls) {
      expect(call.init).toMatchObject({ redirect: 'manual', credentials: 'omit', referrerPolicy: 'no-referrer' })
      expect(call.init.signal).toBeInstanceOf(AbortSignal)
    }
  })

  it('does not trust the content type: the bytes are returned and the magic-byte check decides later', async () => {
    expect(await bytesOf(fetched(fetcherOver([ok(BYTES, { 'content-type': 'text/html' })])))).toEqual([...BYTES])
  })

  it('accepts a body of exactly the cap and a content-length of exactly the cap', async () => {
    const exact = new Uint8Array(MAX_BYTES).fill(7)
    expect(await bytesOf(fetched(fetcherOver([ok(exact, { 'content-length': String(MAX_BYTES) })])))).toEqual([...exact])
  })

  it('answers network when the request itself fails', async () => {
    const failing = fetcherOver([() => Promise.reject(new TypeError('fetch failed'))])
    expect(await fetched(failing)).toEqual({ ok: false, failure: 'network' })
  })

  it.each([404, 403, 500, 503, 304, 300])('answers bad_status for status %i', async (status) => {
    expect(await fetched(fetcherOver([() => new Response(null, { status })]))).toEqual({ ok: false, failure: 'bad_status' })
  })
})

describe('size cap', () => {
  it('rejects a declared length over the cap without reading the body', async () => {
    let pulled = false
    const step: Step = () =>
      new Response(new ReadableStream<Uint8Array>({ pull: () => void (pulled = true) }, { highWaterMark: 0 }), { status: 200, headers: { 'content-length': String(MAX_BYTES + 1) } })
    expect(await fetched(fetcherOver([step]))).toEqual({ ok: false, failure: 'too_large' })
    expect(pulled).toBe(false)
  })

  it('aborts a body that grows past the cap while streaming, and cancels the stream', async () => {
    let cancelled = false
    const step: Step = ({ init }) =>
      new Response(
        bodyOf([{ atMs: 0, bytes: new Uint8Array(6) }, { atMs: 0, bytes: new Uint8Array(6) }, { atMs: 0, bytes: new Uint8Array(6) }], init.signal, () => void (cancelled = true)),
        { status: 200 },
      )
    expect(await fetched(fetcherOver([step]))).toEqual({ ok: false, failure: 'too_large' })
    expect(cancelled).toBe(true)
  })

  it('does not believe a small content-length when the body is larger', async () => {
    const step: Step = () => new Response(new Uint8Array(MAX_BYTES + 5), { status: 200, headers: { 'content-length': '3' } })
    expect(await fetched(fetcherOver([step]))).toEqual({ ok: false, failure: 'too_large' })
  })
})

describe('redirects', () => {
  it('follows relative and absolute locations for every redirect status', async () => {
    for (const status of [301, 302, 303, 307, 308]) {
      calls = []
      expect(await fetched(fetcherOver([redirectTo('/moved.jpg', status), ok()]))).toMatchObject({ ok: true })
      expect(calls.map((call) => call.url)).toEqual([START, 'https://cdn.example.com/moved.jpg'])
    }
  })

  it('follows exactly five redirects and fails on the sixth', async () => {
    const hops = (count: number): Step[] => [...Array.from({ length: count }, (_, index) => redirectTo(`/hop${index}.jpg`)), ok()]
    expect(await fetched(fetcherOver(hops(5)))).toMatchObject({ ok: true })
    calls = []
    expect(await fetched(fetcherOver(hops(6)))).toEqual({ ok: false, failure: 'too_many_redirects' })
    expect(calls).toHaveLength(6)
  })

  it('answers bad_redirect for a redirect with no usable location', async () => {
    expect(await fetched(fetcherOver([() => new Response(null, { status: 302 })]))).toEqual({ ok: false, failure: 'bad_redirect' })
    expect(await fetched(fetcherOver([redirectTo('http://')]))).toEqual({ ok: false, failure: 'bad_redirect' })
  })

  it.each(['ftp://example.com/a.jpg', 'file:///etc/passwd', 'javascript:alert(1)', 'data:image/png;base64,AAAA'])('refuses a redirect to %s without requesting it', async (location) => {
    const result = await fetched(fetcherOver([redirectTo(location), ok()]))
    expect(result.ok).toBe(false)
    expect(calls).toHaveLength(1)
  })
})

describe('blocked addresses', () => {
  const blocked = [
    'http://localhost/a.jpg',
    'http://foo.local/a.jpg',
    'http://127.0.0.1/a.jpg',
    'http://10.0.0.5/a.jpg',
    'http://172.20.0.1/a.jpg',
    'http://192.168.1.1/a.jpg',
    'http://169.254.169.254/latest',
    'http://100.64.0.1/a.jpg',
    'http://0.0.0.0/a.jpg',
    'http://[::1]/a.jpg',
    'http://[fd00::1]/a.jpg',
    'http://[fe80::1]/a.jpg',
    'http://[::ffff:127.0.0.1]/a.jpg',
    'http://[::ffff:a00:1]/a.jpg',
  ]

  it.each(blocked)('never requests the start address %s', async (address) => {
    expect(await fetched(fetcherOver([ok()]), importUrlSchema.parse(address))).toEqual({ ok: false, failure: 'blocked_address' })
    expect(calls).toHaveLength(0)
  })

  it.each(blocked)('refuses a redirect hop to %s after one request', async (address) => {
    expect(await fetched(fetcherOver([redirectTo(address), ok()]))).toEqual({ ok: false, failure: 'blocked_address' })
    expect(calls).toHaveLength(1)
  })

  it('refuses a private hop in the middle of a chain', async () => {
    expect(await fetched(fetcherOver([redirectTo('/a'), redirectTo('http://192.168.0.1/x'), ok()]))).toEqual({ ok: false, failure: 'blocked_address' })
    expect(calls).toHaveLength(2)
  })
})

describe('deadline', () => {
  it('times out a body that never arrives and aborts the request', async () => {
    vi.useFakeTimers()
    const fetcher = fetcherOver([({ init }) => new Response(bodyOf([], init.signal), { status: 200 })])
    const pending = fetched(fetcher)
    await vi.advanceTimersByTimeAsync(DEADLINE_MS - 1)
    expect(calls[0]?.init.signal?.aborted).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(await pending).toEqual({ ok: false, failure: 'timeout' })
    expect(calls[0]?.init.signal?.aborted).toBe(true)
  })

  it('counts the whole body read, not each chunk: a trickle that keeps arriving still times out', async () => {
    vi.useFakeTimers()
    const trickle = [1, 6, 11, 16, 21].map((seconds) => ({ atMs: seconds * 1000, bytes: new Uint8Array(1) }))
    const fetcher = fetcherOver([({ init }) => new Response(bodyOf(trickle, init.signal), { status: 200 })])
    const pending = fetched(fetcher)
    await vi.advanceTimersByTimeAsync(DEADLINE_MS)
    expect(await pending).toEqual({ ok: false, failure: 'timeout' })
  })

  it('shares one deadline across all redirect hops', async () => {
    vi.useFakeTimers()
    const slowHop: Step = ({ init }) =>
      new Promise<Response>((resolve, reject) => {
        const timer = setTimeout(() => resolve(new Response(null, { status: 302, headers: { location: '/next' } })), 9_000)
        init.signal?.addEventListener('abort', () => {
          clearTimeout(timer)
          reject(new DOMException('aborted', 'AbortError'))
        })
      })
    const fetcher = fetcherOver([slowHop, slowHop, ok()])
    const pending = fetched(fetcher)
    await vi.advanceTimersByTimeAsync(DEADLINE_MS)
    expect(await pending).toEqual({ ok: false, failure: 'timeout' })
  })

  it('does not report a timeout for an ordinary network failure', async () => {
    const failing = fetcherOver([() => Promise.reject(new Error('boom'))])
    expect(await fetched(failing)).toEqual({ ok: false, failure: 'network' })
  })
})

describe('import session', () => {
  it('is cleared once after the body is read', async () => {
    await fetched(fetcherOver([redirectTo('/b'), ok()]))
    expect(events).toEqual(['fetch', 'fetch', 'clear'])
  })

  it('is cleared after a failure too', async () => {
    await fetched(fetcherOver([() => new Response(null, { status: 500 })]))
    expect(events).toEqual(['fetch', 'clear'])
  })

  it('a failing clear is a warning, not a failed download', async () => {
    clearFails = true
    expect(await fetched(fetcherOver([ok()]))).toMatchObject({ ok: true })
    const warnings = logger.entries.filter((entry) => entry.level === 'warn')
    expect(warnings).toHaveLength(1)
  })

  it('never logs the image address', async () => {
    await fetched(fetcherOver([redirectTo('http://127.0.0.1/secret.jpg')]))
    clearFails = true
    await fetched(fetcherOver([ok()]))
    expect(JSON.stringify(logger.entries)).not.toContain('token=secret')
  })
})
