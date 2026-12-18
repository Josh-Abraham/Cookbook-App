import type { RecipeRepository } from '../domain/repository'
import type { Logger } from '../logger/logger'
import { serializeError } from '../logger/serializeError'
import type { ImageId } from '../domain/ids'
import type { ImageStore } from './imageStore'

export interface CleanupImagesOptions {
  readonly recipes: RecipeRepository
  readonly store: ImageStore
  readonly logger: Logger
}

/** Startup housekeeping. With no recipes at all the references cannot be trusted, so nothing is deleted. A failure is logged and never stops the app from starting. */
export async function cleanupImages(options: CleanupImagesOptions): Promise<void> {
  const { recipes, store, logger } = options
  try {
    const all = recipes.list()
    const referenced = all.length === 0 ? null : new Set(all.flatMap((recipe): ImageId[] => (recipe.image === null ? [] : [recipe.image])))
    logger.info('picture cleanup finished', { ...(await store.cleanup(referenced)) })
  } catch (error: unknown) {
    logger.warn('picture cleanup failed', { cause: serializeError(error) })
  }
}
