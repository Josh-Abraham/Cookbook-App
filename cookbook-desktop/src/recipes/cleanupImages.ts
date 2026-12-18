import type { CategoryRepository, RecipeRepository } from './repository'
import type { Logger } from '../logger/logger'
import { serializeError } from '../logger/serializeError'
import type { ImageId } from '../images'
import type { ImageStore } from '../images'

export interface CleanupImagesOptions {
  readonly recipes: RecipeRepository
  readonly categories: CategoryRepository
  readonly store: ImageStore
  readonly logger: Logger
}

/** Startup housekeeping. Recipe and section pictures are kept. With no recipes at all the references cannot be trusted, so nothing is deleted. A failure is logged and never stops the app from starting. */
export async function cleanupImages(options: CleanupImagesOptions): Promise<void> {
  const { recipes, categories, store, logger } = options
  try {
    const all = recipes.list()
    const pictures = [...all.map((recipe) => recipe.image), ...categories.list().map((category) => category.image)]
    const referenced = all.length === 0 ? null : new Set(pictures.filter((image): image is ImageId => image !== null))
    logger.info('picture cleanup finished', { ...(await store.cleanup(referenced)) })
  } catch (error: unknown) {
    logger.warn('picture cleanup failed', { cause: serializeError(error) })
  }
}
