import type { DraftPicture, ImportOutcome } from '../domain/importOutcome'
import { urlForLog } from '../domain/importUrl'
import type { ImportUrl } from '../domain/importUrl'
import type { ImageFetcher } from '../images/imageFetcher'
import type { ImageStager } from '../images/imageStager'
import { stagedPictureOf } from '../images/stagedPicture'
import type { Logger } from '../logger/logger'
import { serializeError } from '../logger/serializeError'
import { IMPORT_STAGES } from './stageTimer'
import type { StageTimer } from './stageTimer'

/** Fetches and stages a recipe's picture; never throws, because a missing picture never fails an import. */
export type PictureStep = (imageUrl: ImportUrl | null) => Promise<DraftPicture>

export interface PictureStepOptions {
  readonly fetcher: ImageFetcher
  readonly stager: ImageStager
  readonly stages: StageTimer
  readonly logger: Logger
  readonly requestId: string
}

export function createPictureStep(options: PictureStepOptions): PictureStep {
  const { fetcher, stager, stages, logger, requestId } = options
  return async (imageUrl) => {
    if (imageUrl === null) return { image: null }
    const target = urlForLog(imageUrl)
    const skipped = (fields: Readonly<Record<string, unknown>>): DraftPicture => {
      logger.warn('import picture skipped', { requestId, target, ...fields })
      return { image: null, imageSkipped: true }
    }
    try {
      const fetched = await stages.timeAsync(IMPORT_STAGES.fetchImage, () => fetcher.fetch(imageUrl))
      if (!fetched.ok) return skipped({ reason: fetched.failure })
      const token = await stages.timeAsync(IMPORT_STAGES.stageImage, () => stager.stage(fetched.bytes))
      return { image: stagedPictureOf(token) }
    } catch (error: unknown) {
      return skipped({ reason: 'unusable_image', cause: serializeError(error) })
    }
  }
}

/** The outcome with its draft carrying the picture step's result. */
export function withPicture(outcome: ImportOutcome, picture: DraftPicture): ImportOutcome {
  return { ...outcome, draft: { ...outcome.draft, ...picture } }
}
