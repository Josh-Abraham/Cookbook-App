import { z } from 'zod'
import { parseCategoryNameInput, parseCategoryOrder } from '../domain/category'
import type { CategorySummary } from '../domain/category'
import { parseCategoryId, parseImageId, parseRecipeId } from '../domain/ids'
import type { ImageId } from '../domain/ids'
import type { FileImportOutcome, ImportOutcome, ImportSource, PasteImportResult } from '../domain/importOutcome'
import { parseCreateRecipeInput, parseUpdateRecipeInput } from '../domain/recipe'
import type { Category, ImageChange } from '../domain/recipe'
import { parseMoveRecipesInput, parseRecipeFilter } from '../domain/recipeListing'
import type { CategoryRepository, RecipeRepository } from '../domain/repository'
import { AppError } from '../errors/appError'
import { ERRORS } from '../errors/catalogue'
import type { ErrorDefinition } from '../errors/catalogue'
import type { ClipboardPort } from '../import/clipboardPort'
import type { ImageFetcher } from '../images/imageFetcher'
import type { ImageStager } from '../images/imageStager'
import type { ImageStore } from '../images/imageStore'
import { stagePickedPicture } from '../images/stagePickedPicture'
import { createPictureStep } from '../import/importPicture'
import type { PictureStep } from '../import/importPicture'
import { importRecipeFromPaste, importRecipeFromPdf, importRecipeFromPhotos } from '../import/importRecipe'
import type { SingleFlight } from '../import/singleFlight'
import { bookmarkletUrl } from '../import/structuredDataSnippet'
import { createStageTimer, IMPORT_STAGES } from '../import/stageTimer'
import type { StageTimer } from '../import/stageTimer'
import type { LogFields, Logger } from '../logger/logger'
import type { FilePicker } from '../import/files/filePicker'
import type { FileReader } from '../import/files/fileReader'
import type { HandwritingAvailability, HandwritingReader } from '../import/ocr/handwritingReader'
import type { OcrReader, ReadingSummary } from '../import/ocr/ocrPort'
import { PDF_LIMITS } from '../import/pdf/pdfLimits'
import type { PdfTextExtractor } from '../import/pdf/pdfTextExtractor'
import { errorOfPdfFileFailure } from '../import/pdf/pdfUnreadable'
import { serializeError } from '../logger/serializeError'
import { logFailure } from '../errors/logFailure'
import type { FileImportResult, RecipeSummaryView, RecipeView, Result, StageFromFileResult } from './contract'
import { recipeView, summaryView } from './recipeView'

export interface ImportDependencies {
  readonly clipboard: ClipboardPort
  readonly filePicker: FilePicker
  readonly fileReader: FileReader
  readonly pdfExtractor: PdfTextExtractor
  readonly ocr: OcrReader
  readonly handwriting: HandwritingReader
  readonly handwritingAvailability: HandwritingAvailability
  readonly now: () => number
}

export interface ImageDependencies {
  readonly store: ImageStore
  readonly stager: ImageStager
  readonly fetcher: ImageFetcher
}

export interface HandlerDependencies {
  readonly recipes: RecipeRepository
  readonly images: ImageDependencies
  readonly categories: CategoryRepository
  readonly importing: ImportDependencies
  readonly importGuard: SingleFlight
  readonly logger: Logger
  readonly newRequestId: () => string
}

interface ImportContext {
  readonly stages: StageTimer
  recordSource(source: ImportSource): void
  recordReading(reading: ReadingSummary): void
}

export interface Handlers {
  recipesList(filter?: unknown): Result<RecipeSummaryView[]>
  recipesGet(id: unknown): Result<RecipeView>
  recipesCreate(input: unknown): Promise<Result<RecipeView>>
  recipesUpdate(id: unknown, input: unknown): Promise<Result<RecipeView>>
  recipesDelete(id: unknown): Promise<Result<null>>
  recipesMove(input: unknown): Result<null>
  recipesImportFromClipboard(): Promise<Result<PasteImportResult>>
  recipesImportFromPdf(): Promise<Result<FileImportResult>>
  recipesImportFromPhotos(): Promise<Result<FileImportResult>>
  imagesStageFromFile(): Promise<Result<StageFromFileResult>>
  categoriesList(): Result<CategorySummary[]>
  categoriesCreate(input: unknown): Result<Category>
  categoriesRename(id: unknown, input: unknown): Result<Category>
  categoriesReorder(ids: unknown): Result<null>
  categoriesDelete(id: unknown): Result<null>
  bookmarkletCode(): Result<string>
  bookmarkletCopy(): Promise<Result<null>>
}

function parseAtBoundary<Parsed>(
  invalid: ErrorDefinition,
  parse: (value: unknown) => Parsed,
  value: unknown,
): Parsed {
  try {
    return parse(value)
  } catch (error: unknown) {
    if (error instanceof z.ZodError) {
      const issues = error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ')
      throw new AppError(invalid, { params: { issues }, cause: error })
    }
    throw error
  }
}

function readingFields(source: ImportSource, reading: ReadingSummary): LogFields {
  return {
    readVia: reading.readVia,
    [source === 'photo' ? 'images' : 'pages']: reading.count,
    handwritingReader: reading.handwriting.reader,
    handwritingPages: reading.handwriting.pages,
    handwritingMs: Math.round(reading.handwriting.durationMs),
    ...(reading.handwriting.skipped > 0 ? { handwritingSkipped: reading.handwriting.skipped } : {}),
    ...(reading.passes === undefined ? {} : { passes: reading.passes }),
    ...(reading.meanConfidence === undefined ? {} : { meanConfidence: reading.meanConfidence }),
  }
}

/** Builds the IPC entry points: parse input, call the repository, map errors to Result. Logs failures once. */
export function createHandlers(dependencies: HandlerDependencies): Handlers {
  const { recipes, images, categories, importing, importGuard, logger, newRequestId } = dependencies

  const failed = (operation: string, requestId: string, thrown: unknown, extraFields: LogFields): Result<never> => {
    const error = logFailure(logger, { operation, requestId, thrown, extraFields })
    return {
      ok: false,
      error: {
        code: error.code,
        message: error.message,
        ...(error.userMessage === undefined ? {} : { userMessage: error.userMessage }),
      },
    }
  }

  const run = <Value>(operation: string, action: () => Value): Result<Value> => {
    const requestId = newRequestId()
    try {
      return { ok: true, value: action() }
    } catch (thrown: unknown) {
      return failed(operation, requestId, thrown, {})
    }
  }

  const runAsync = async <Value>(
    operation: string,
    action: (requestId: string) => Promise<Value>,
    failureFields: () => LogFields = () => ({}),
  ): Promise<Result<Value>> => {
    const requestId = newRequestId()
    try {
      return { ok: true, value: await action(requestId) }
    } catch (thrown: unknown) {
      return failed(operation, requestId, thrown, failureFields())
    }
  }

  const runImport = <Imported extends ImportOutcome>(
    operation: string,
    initialSource: ImportSource,
    work: (context: ImportContext, requestId: string) => Imported | Promise<Imported>,
  ): Promise<Result<Imported>> => {
    const startedAt = importing.now()
    const stages = createStageTimer(importing.now)
    let source = initialSource
    let reading: ReadingSummary | undefined
    const summary = (): LogFields => ({
      source,
      ...(reading === undefined ? {} : readingFields(source, reading)),
      duration_ms: Math.round(importing.now() - startedAt),
      stages: stages.durations(),
    })
    const context: ImportContext = {
      stages,
      recordSource: (recorded) => {
        source = recorded
      },
      recordReading: (recorded) => {
        reading = recorded
      },
    }
    return runAsync(
      operation,
      async (requestId) => {
        const release = importGuard.enter()
        try {
          const outcome = await work(context, requestId)
          logger.info('import finished', {
            requestId,
            operation,
            outcome: outcome.kind,
            ...(outcome.kind === 'partial' ? { missing: outcome.missing } : {}),
            ...summary(),
          })
          return outcome
        } finally {
          release()
        }
      },
      summary,
    )
  }

  const importPicked = async <Picked>(
    operation: string,
    source: ImportSource,
    pick: () => Promise<Picked | null>,
    work: (picked: Picked, context: ImportContext) => Promise<FileImportOutcome>,
  ): Promise<Result<FileImportResult>> => {
    let picked: Picked | null
    try {
      picked = await pick()
    } catch (thrown: unknown) {
      return failed(operation, newRequestId(), thrown, { source })
    }
    if (picked === null) return { ok: true, value: { kind: 'cancelled' } }
    const chosen = picked
    const imported = await runImport(operation, source, (context) => work(chosen, context))
    return imported.ok ? { ok: true, value: { kind: 'imported', outcome: imported.value } } : imported
  }

  const pictureStep = (context: ImportContext, requestId: string): PictureStep =>
    createPictureStep({ fetcher: images.fetcher, stager: images.stager, stages: context.stages, logger, requestId })

  const discardPromoted = async (imageId: ImageId | null, requestId: string): Promise<void> => {
    if (imageId !== null) await removeQuietly(imageId, 'promoted picture could not be removed', requestId)
  }

  const removeQuietly = async (imageId: ImageId, message: string, requestId: string): Promise<void> => {
    try {
      await images.store.remove(imageId)
    } catch (error: unknown) {
      logger.warn(message, { requestId, imageId, cause: serializeError(error) })
    }
  }

  const promoteStaged = async (token: string): Promise<{ readonly imageId: ImageId; readonly fresh: boolean }> => {
    const imageId = parseAtBoundary(ERRORS.RECIPE_IMAGE_INVALID, parseImageId, token)
    return { imageId, fresh: (await images.store.promote(imageId)) === 'promoted' }
  }

  const savedOrDiscarded = async <Saved>(requestId: string, promoted: ImageId | null, save: () => Saved): Promise<Saved> => {
    try {
      return save()
    } catch (error: unknown) {
      await discardPromoted(promoted, requestId)
      throw error
    }
  }

  return {
    recipesList: (filter) =>
      run('recipes.list', () => recipes.list(parseAtBoundary(ERRORS.RECIPE_LIST_INVALID, parseRecipeFilter, filter)).map(summaryView)),
    recipesMove: (input) =>
      run('recipes.move', () => {
        const { ids, categoryId } = parseAtBoundary(ERRORS.RECIPE_MOVE_INVALID, parseMoveRecipesInput, input)
        recipes.move(ids, categoryId)
        return null
      }),
    recipesGet: (id) =>
      run('recipes.get', () => recipeView(recipes.get(parseAtBoundary(ERRORS.RECIPE_ID_INVALID, parseRecipeId, id)))),
    recipesCreate: (input) =>
      runAsync('recipes.create', async (requestId) => {
        const { image, ...fields } = parseAtBoundary(ERRORS.RECIPE_INVALID, parseCreateRecipeInput, input)
        if (image.kind === 'none') return recipeView(recipes.create({ ...fields, image }))
        const { imageId, fresh } = await promoteStaged(image.token)
        if (!fresh) throw new AppError(ERRORS.RECIPE_IMAGE_INVALID)
        return recipeView(await savedOrDiscarded(requestId, imageId, () => recipes.create({ ...fields, image: { kind: 'set', imageId } })))
      }),
    recipesUpdate: (rawId, input) =>
      runAsync('recipes.update', async (requestId) => {
        const id = parseAtBoundary(ERRORS.RECIPE_ID_INVALID, parseRecipeId, rawId)
        const { image, ...fields } = parseAtBoundary(ERRORS.RECIPE_INVALID, parseUpdateRecipeInput, input)
        let change: ImageChange = { kind: 'keep' }
        let promoted: ImageId | null = null
        if (image.kind === 'none') change = image
        if (image.kind === 'staged') {
          const staged = await promoteStaged(image.token)
          if (staged.fresh) {
            promoted = staged.imageId
            change = { kind: 'set', imageId: staged.imageId }
          } else if (recipes.get(id).image !== staged.imageId) {
            throw new AppError(ERRORS.RECIPE_IMAGE_INVALID)
          }
        }
        const updated = await savedOrDiscarded(requestId, promoted, () => recipes.update(id, { ...fields, image: change }))
        if (updated.previousImage !== null && updated.previousImage !== updated.recipe.image) {
          await removeQuietly(updated.previousImage, 'replaced picture could not be deleted', requestId)
        }
        return recipeView(updated.recipe)
      }),
    recipesDelete: (id) =>
      runAsync('recipes.delete', async (requestId) => {
        const removed = recipes.delete(parseAtBoundary(ERRORS.RECIPE_ID_INVALID, parseRecipeId, id))
        if (removed !== null) await removeQuietly(removed, 'deleted recipe picture could not be deleted', requestId)
        return null
      }),
    recipesImportFromClipboard: () =>
      runImport('recipes.importFromClipboard', 'clipboard', async (context, requestId) =>
        importRecipeFromPaste({ stages: context.stages, picture: pictureStep(context, requestId), onRouted: context.recordSource })(
          await importing.clipboard.readText(),
        ),
      ),
    recipesImportFromPdf: () =>
      importPicked('recipes.importFromPdf', 'pdf', () => importing.filePicker.pickPdf(), async (file, context) => {
        const read = await context.stages.timeAsync(IMPORT_STAGES.readFile, () => importing.fileReader.read(file, PDF_LIMITS.maxBytes))
        if (!read.ok) throw errorOfPdfFileFailure(read)
        return importRecipeFromPdf({
          extractor: importing.pdfExtractor,
          ocr: importing.ocr,
          handwriting: importing.handwriting,
          handwritingAvailability: importing.handwritingAvailability,
          stages: context.stages,
          onRead: context.recordReading,
        })(read.bytes)
      }),
    recipesImportFromPhotos: () =>
      importPicked('recipes.importFromPhotos', 'photo', () => importing.filePicker.pickPhotos(), (files, context) =>
        importRecipeFromPhotos({
          fileReader: importing.fileReader,
          ocr: importing.ocr,
          handwriting: importing.handwriting,
          handwritingAvailability: importing.handwritingAvailability,
          stages: context.stages,
          onRead: context.recordReading,
        })(files),
      ),
    imagesStageFromFile: () =>
      runAsync('images.stageFromFile', async (): Promise<StageFromFileResult> => {
        const staged = await stagePickedPicture({ picker: importing.filePicker, reader: importing.fileReader, stager: images.stager })
        return staged === null ? { kind: 'cancelled' } : { kind: 'staged', ...staged }
      }),
    categoriesList: () => run('categories.list', () => categories.list()),
    categoriesCreate: (input) =>
      run('categories.create', () => categories.create(parseAtBoundary(ERRORS.CATEGORY_NAME_INVALID, parseCategoryNameInput, input).name)),
    categoriesRename: (id, input) =>
      run('categories.rename', () =>
        categories.rename(
          parseAtBoundary(ERRORS.CATEGORY_ID_INVALID, parseCategoryId, id),
          parseAtBoundary(ERRORS.CATEGORY_NAME_INVALID, parseCategoryNameInput, input).name,
        ),
      ),
    categoriesReorder: (ids) =>
      run('categories.reorder', () => {
        categories.reorder(parseAtBoundary(ERRORS.CATEGORY_ORDER_INVALID, parseCategoryOrder, ids))
        return null
      }),
    categoriesDelete: (id) =>
      run('categories.delete', () => {
        categories.delete(parseAtBoundary(ERRORS.CATEGORY_ID_INVALID, parseCategoryId, id))
        return null
      }),
    bookmarkletCode: () => run('bookmarklet.code', () => bookmarkletUrl()),
    bookmarkletCopy: () =>
      runAsync('bookmarklet.copy', async () => {
        await importing.clipboard.writeText(bookmarkletUrl())
        return null
      }),
  }
}
