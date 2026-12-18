import { describe, expect, it } from 'vitest'
import { importUrlSchema } from '../domain/importUrl'
import type { ImportOutcome } from '../domain/importOutcome'
import { AppError } from '../errors/appError'
import { ERRORS } from '../errors/catalogue'
import type { ImageFetchFailure, ImageFetcher } from '../images/imageFetcher'
import type { ImageStager } from '../images/imageStager'
import { capturingLogger } from '../testSupport/fixtures'
import { STUB_IMAGE_ID } from '../testSupport/imageDoubles'
import { createPictureStep, withPicture } from './importPicture'
import { createStageTimer } from './stageTimer'

const URL_WITH_SECRETS = importUrlSchema.parse('https://img.example.com/photos/a.jpg?sig=topsecret#frag')
const BYTES = new Uint8Array([4, 5, 6])

function setup(fetcher: ImageFetcher, stager: ImageStager) {
  const logger = capturingLogger()
  let clock = 0
  const stages = createStageTimer(() => (clock += 3))
  const step = createPictureStep({ fetcher, stager, stages, logger, requestId: 'req-9' })
  return { logger, stages, step }
}

const workingFetcher: ImageFetcher = { fetch: () => Promise.resolve({ ok: true, bytes: BYTES }) }
const workingStager: ImageStager = { stage: () => Promise.resolve(STUB_IMAGE_ID) }

describe('picture step', () => {
  it('does nothing and logs nothing when the page named no picture', async () => {
    const { step, logger } = setup({ fetch: () => Promise.reject(new Error('unused')) }, { stage: () => Promise.reject(new Error('unused')) })
    expect(await step(null)).toEqual({ image: null })
    expect(logger.entries).toEqual([])
  })

  it('stages the downloaded bytes and returns the token with its staged address', async () => {
    const received: Uint8Array[] = []
    const { step, logger, stages } = setup(workingFetcher, { stage: (bytes) => (received.push(bytes), Promise.resolve(STUB_IMAGE_ID)) })
    expect(await step(URL_WITH_SECRETS)).toEqual({ image: { token: STUB_IMAGE_ID, imageUrl: `cookbook-image://staged/${STUB_IMAGE_ID}` } })
    expect(received).toEqual([BYTES])
    expect(logger.entries).toEqual([])
    expect(Object.keys(stages.durations()).sort()).toEqual(['fetch_image', 'stage_image'])
  })

  it.each<ImageFetchFailure>(['blocked_address', 'too_many_redirects', 'bad_redirect', 'bad_status', 'too_large', 'timeout', 'network'])(
    'skips the picture when the download fails with %s, and logs origin and path only',
    async (failure) => {
      const { step, logger } = setup({ fetch: () => Promise.resolve({ ok: false, failure }) }, { stage: () => Promise.reject(new Error('unused')) })
      expect(await step(URL_WITH_SECRETS)).toEqual({ image: null, imageSkipped: true })
      expect(logger.entries).toEqual([
        { level: 'warn', message: 'import picture skipped', fields: { requestId: 'req-9', target: 'https://img.example.com/photos/a.jpg', reason: failure } },
      ])
    },
  )

  it('skips the picture when the bytes are not a usable image, whatever the failure', async () => {
    for (const thrown of [new AppError(ERRORS.IMPORT_IMAGE_UNREADABLE, { params: { reason: 'x' } }), new AppError(ERRORS.IMAGE_STORAGE_FAILURE), new Error('boom')]) {
      const { step, logger } = setup(workingFetcher, { stage: () => Promise.reject(thrown) })
      expect(await step(URL_WITH_SECRETS)).toEqual({ image: null, imageSkipped: true })
      expect(logger.entries).toHaveLength(1)
      expect(logger.entries[0]?.level).toBe('warn')
    }
  })

  it('skips the picture when the fetcher itself throws', async () => {
    const { step } = setup({ fetch: () => Promise.reject(new Error('unexpected')) }, workingStager)
    expect(await step(URL_WITH_SECRETS)).toEqual({ image: null, imageSkipped: true })
  })

  it('never writes the query or fragment of the address to the log', async () => {
    const { step, logger } = setup(workingFetcher, { stage: () => Promise.reject(new AppError(ERRORS.IMPORT_IMAGE_UNREADABLE, { params: { reason: 'x' } })) })
    await step(URL_WITH_SECRETS)
    expect(JSON.stringify(logger.entries)).not.toMatch(/topsecret|frag|sig=/)
  })
})

describe('withPicture', () => {
  const complete: ImportOutcome = { kind: 'complete', draft: { title: 'T', totalTime: '', yield: '', ingredients: ['a'], instructions: ['b'], notes: '' } }
  const partial: ImportOutcome = { kind: 'partial', missing: ['instructions'], draft: { title: 'T', totalTime: '', yield: '', ingredients: ['a'], instructions: [], notes: '' } }

  it('adds the staged picture to a complete draft', () => {
    const picture = { image: { token: STUB_IMAGE_ID, imageUrl: 'cookbook-image://staged/x' } }
    expect(withPicture(complete, picture)).toEqual({ kind: 'complete', draft: { ...complete.draft, ...picture } })
  })

  it('keeps a partial outcome partial and adds imageSkipped', () => {
    expect(withPicture(partial, { image: null, imageSkipped: true })).toEqual({ ...partial, draft: { ...partial.draft, image: null, imageSkipped: true } })
  })

  it('marks a draft with no picture as having none, without imageSkipped', () => {
    expect(withPicture(complete, { image: null }).draft).not.toHaveProperty('imageSkipped')
  })
})
