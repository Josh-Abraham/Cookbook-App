import { z } from 'zod'
import { parseCategoryNameInput, parseCategoryOrder, parseCategoryPictureInput, parseCreateCategoryInput } from '../recipes'
import { parseCategoryId, parseRecipeId } from '../recipes'
import { parseImageId } from '../images'
import type { ImageId } from '../images'
import type { FileImportOutcome, ImportOutcome, ImportSource, PasteImportResult } from '../importing'
import { parseCreateRecipeInput, parseUpdateRecipeInput } from '../recipes'
import type { ImageChange } from '../recipes'
import { parseMoveRecipesInput, parseRecipeFilter, parseSearchQuery } from '../recipes'
import type { CategoryRepository, RecipeRepository } from '../recipes'
import { AppError } from '../errors/appError'
import { ERRORS } from '../errors/catalogue'
import type { ErrorDefinition } from '../errors/catalogue'
import type { Clipboard } from '../importing'
import type { ImageFetcher } from '../importing'
import type { ImageStager } from '../importing'
import type { ImageStore } from '../images'
import { stagePickedPicture } from '../importing'
import { createPictureStep } from '../importing'
import type { PictureStep } from '../importing'
import { importRecipeFromPaste, importRecipeFromPdf, importRecipeFromPhotos } from '../importing'
import type { SingleFlight } from '../shared/singleFlight'
import { bookmarkletUrl } from '../importing'
import { createStageTimer, IMPORT_STAGES } from '../importing'
import type { StageTimer } from '../importing'
import type { LogFields, Logger } from '../logger/logger'
import type { FilePicker } from '../importing'
import type { FileReader } from '../importing'
import type { HandwritingAvailability, HandwritingReader } from '../importing'
import type { OcrReader, ReadingSummary } from '../importing'
import { PDF_LIMITS } from '../importing'
import type { PdfTextExtractor } from '../importing'
import { errorOfPdfFileFailure } from '../importing'
import { serializeError } from '../logger/serializeError'
import { logFailure } from '../logger/logFailure'
import type { CategorySummaryView, CategoryView, FileImportResult, RecipeSearchHitView, RecipeSummaryView, RecipeView, Result, StageFromFileResult } from './contract'
import { categorySummaryView, categoryView, recipeView, searchHitView, summaryView } from './recipeView'

export interface ImportDependencies {
  readonly clipboard: Clipboard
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
  recipesSearch(query: unknown): Result<RecipeSearchHitView[]>
  recipesGet(id: unknown): Result<RecipeView>
  recipesCreate(input: unknown): Promise<Result<RecipeView>>
  recipesUpdate(id: unknown, input: unknown): Promise<Result<RecipeView>>
  recipesDelete(id: unknown): Promise<Result<null>>
  recipesMove(input: unknown): Result<null>
  recipesImportFromClipboard(): Promise<Result<PasteImportResult>>
  recipesImportFromPdf(): Promise<Result<FileImportResult>>
  recipesImportFromPhotos(): Promise<Result<FileImportResult>>
  imagesStageFromFile(): Promise<Result<StageFromFileResult>>
  categoriesList(): Result<CategorySummaryView[]>
  categoriesCreate(input: unknown): Promise<Result<CategoryView>>
  categoriesRename(id: unknown, input: unknown): Result<CategoryView>
  categoriesSetPicture(id: unknown, image: unknown): Promise<Result<CategoryView>>
  categoriesReorder(ids: unknown): Result<null>
  categoriesDelete(id: unknown): Promise<Result<null>>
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

  const stagedReplacement = async (token: string, currentImage: () => ImageId | null): Promise<{ readonly imageId: ImageId; readonly promoted: ImageId | null }> => {
    const staged = await promoteStaged(token)
    if (staged.fresh) return { imageId: staged.imageId, promoted: staged.imageId }
    if (currentImage() !== staged.imageId) throw new AppError(ERRORS.RECIPE_IMAGE_INVALID)
    return { imageId: staged.imageId, promoted: null }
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
    recipesSearch: (query) =>
      run('recipes.search', () => recipes.search(parseAtBoundary(ERRORS.RECIPE_LIST_INVALID, parseSearchQuery, query)).map(searchHitView)),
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
          const replacement = await stagedReplacement(image.token, () => recipes.get(id).image)
          promoted = replacement.promoted
          change = { kind: 'set', imageId: replacement.imageId }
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
    categoriesList: () => run('categories.list', () => categories.list().map(categorySummaryView)),
    categoriesCreate: (input) =>
      runAsync('categories.create', async (requestId) => {
        const { image, ...fields } = parseAtBoundary(ERRORS.CATEGORY_NAME_INVALID, parseCreateCategoryInput, input)
        if (image.kind === 'none') return categoryView(categories.create({ ...fields, image: null }))
        const { imageId, fresh } = await promoteStaged(image.token)
        if (!fresh) throw new AppError(ERRORS.RECIPE_IMAGE_INVALID)
        return categoryView(await savedOrDiscarded(requestId, imageId, () => categories.create({ ...fields, image: imageId })))
      }),
    categoriesRename: (id, input) =>
      run('categories.rename', () =>
        categoryView(
          categories.rename(
            parseAtBoundary(ERRORS.CATEGORY_ID_INVALID, parseCategoryId, id),
            parseAtBoundary(ERRORS.CATEGORY_NAME_INVALID, parseCategoryNameInput, input).name,
          ),
        ),
      ),
    categoriesSetPicture: (rawId, rawImage) =>
      runAsync('categories.setPicture', async (requestId) => {
        const id = parseAtBoundary(ERRORS.CATEGORY_ID_INVALID, parseCategoryId, rawId)
        const image = parseAtBoundary(ERRORS.RECIPE_IMAGE_INVALID, parseCategoryPictureInput, rawImage)
        const replacement =
          image.kind === 'staged'
            ? await stagedReplacement(image.token, () => categories.list().find((category) => category.id === id)?.image ?? null)
            : { imageId: null, promoted: null }
        const updated = await savedOrDiscarded(requestId, replacement.promoted, () => categories.setPicture(id, replacement.imageId))
        if (updated.previousImage !== null && updated.previousImage !== updated.category.image) {
          await removeQuietly(updated.previousImage, 'replaced section picture could not be deleted', requestId)
        }
        return categoryView(updated.category)
      }),
    categoriesReorder: (ids) =>
      run('categories.reorder', () => {
        categories.reorder(parseAtBoundary(ERRORS.CATEGORY_ORDER_INVALID, parseCategoryOrder, ids))
        return null
      }),
    categoriesDelete: (id) =>
      runAsync('categories.delete', async (requestId) => {
        const removed = categories.delete(parseAtBoundary(ERRORS.CATEGORY_ID_INVALID, parseCategoryId, id))
        if (removed !== null) await removeQuietly(removed, 'deleted section picture could not be deleted', requestId)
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
