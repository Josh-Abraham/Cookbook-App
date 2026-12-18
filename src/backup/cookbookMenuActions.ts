import { ERRORS } from '../errors/catalogue'
import { logFailure } from '../errors/logFailure'
import type { Logger } from '../logger/logger'
import type { CookbookDialogs, CookbookExportSummary, CookbookImportSummary, CookbookMessages } from './cookbookPorts'

export const IMPORT_READY_MESSAGE = 'Import ready. Cookbook will close now. Open it again to see your recipes.'

export interface CookbookMenuDependencies {
  readonly dialogs: CookbookDialogs
  readonly messages: CookbookMessages
  readonly exportCookbook: (target: string) => Promise<CookbookExportSummary>
  readonly importCookbook: (source: string) => Promise<CookbookImportSummary>
  readonly quit: () => void
  readonly logger: Logger
  readonly newRequestId: () => string
  readonly now: () => number
}

export interface CookbookMenuActions {
  exportCookbook(): Promise<void>
  importCookbook(): Promise<void>
}

function exportedMessage(recipes: number): string {
  return `Exported ${recipes} ${recipes === 1 ? 'recipe' : 'recipes'}.`
}

/** The File-menu entry points: choose a file, run the transfer, show the outcome. Failures are logged once and shown as a message box. */
export function createCookbookMenuActions(dependencies: CookbookMenuDependencies): CookbookMenuActions {
  const { dialogs, messages, logger, newRequestId, now } = dependencies

  const perform = async (
    operation: string,
    choose: () => Promise<string | null>,
    work: (path: string, requestId: string, startedAt: number) => Promise<void>,
  ): Promise<void> => {
    const requestId = newRequestId()
    try {
      const path = await choose()
      if (path === null) return
      await work(path, requestId, now())
    } catch (thrown: unknown) {
      const error = logFailure(logger, { operation, requestId, thrown, extraFields: {} })
      await messages.showError(error.userMessage ?? ERRORS.INTERNAL_ERROR.userMessage)
    }
  }

  return {
    exportCookbook: () =>
      perform('cookbook.export', () => dialogs.chooseExportTarget(), async (target, requestId, startedAt) => {
        const summary = await dependencies.exportCookbook(target)
        logger.info('cookbook exported', { requestId, recipes: summary.recipes, pictures: summary.pictures, duration_ms: Math.round(now() - startedAt) })
        if (summary.missingPictures > 0) logger.warn('recipes exported without a picture', { requestId, missingPictures: summary.missingPictures })
        await messages.showInfo(exportedMessage(summary.recipes))
      }),
    importCookbook: () =>
      perform('cookbook.import', () => dialogs.chooseImportSource(), async (source, requestId, startedAt) => {
        const summary = await dependencies.importCookbook(source)
        logger.info('cookbook import prepared', { requestId, recipes: summary.recipes, pictures: summary.pictures, duration_ms: Math.round(now() - startedAt) })
        if (summary.droppedPictures > 0) logger.warn('recipes imported without a picture', { requestId, droppedPictures: summary.droppedPictures })
        await messages.showInfo(IMPORT_READY_MESSAGE)
        dependencies.quit()
      }),
  }
}
