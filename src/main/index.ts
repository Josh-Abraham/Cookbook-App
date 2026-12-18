import { randomUUID } from 'node:crypto'
import { rm } from 'node:fs/promises'
import { availableParallelism } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, protocol } from 'electron'
import { applyPendingImport } from '../backup/applyPendingImport'
import { createCookbookMenuActions } from '../backup/cookbookMenuActions'
import { liveCookbookPaths } from '../backup/cookbookPaths'
import { createCookbookExporter } from '../backup/exportCookbook'
import { createCookbookImporter } from '../backup/importCookbook'
import { createSqliteCategoryRepository } from '../recipes/database/sqliteCategoryRepository'
import { createSqliteRecipeRepository } from '../recipes/database/sqliteRecipeRepository'
import { openDatabase } from '../recipes/database/openDatabase'
import { cleanupImages } from '../recipes/cleanupImages'
import { IMAGE_LIMITS } from '../importing/pictures/imageLimits'
import { IMAGE_SCHEME } from '../images/imageUrl'
import { createImageStager } from '../importing/pictures/imageStager'
import { createFsImageStore } from '../images/fsImageStore'
import { createSqliteCookbookWriter, restoreSqliteCookbookFile } from '../backup/sqliteCookbookFile'
import { imageFoldersUnder } from '../images/imageFolders'
import { createNetImageFetcher } from '../importing/pictures/netImageFetcher'
import { codeOf, createLlamaHandwritingReader, handwritingThreads, UNAVAILABLE_HANDWRITING_PROCESS } from '../importing/handwriting/llamaHandwritingReader'
import { checkReaderAvailable } from '../importing/handwriting/readerAvailability'
import { locateReader } from '../importing/handwriting/readerLocation'
import { createHandlers } from '../ipc/handlers'
import { registerHandlers } from '../ipc/registerHandlers'
import { createSingleFlight } from '../shared/singleFlight'
import { createNodeFileReader } from '../reader/nodeFileReader'
import { OCR_LIMITS } from '../importing/photos/ocrLimits'
import { PDF_LIMITS } from '../importing/pdf/pdfLimits'
import { createUtilityReader } from '../reader/utilityReader'
import { createJsonLinesLogger } from '../logger/jsonLinesLogger'
import { serializeError } from '../logger/serializeError'
import { appMenuTemplate } from './appMenu'
import { createCookbookDialogs } from './dialogCookbookFiles'
import { createDialogFilePicker } from './dialogFilePicker'
import { createImageProtocolHandler } from './imageProtocol'
import { createImportSession } from './importSession'
import { APP_ICON_PATH, blockNavigationAwayFrom, MAIN_WINDOW_OPTIONS } from './mainWindow'
import { startReaderUtilityWorker } from './readerUtilityWorker'

const holdsInstanceLock = app.requestSingleInstanceLock()

protocol.registerSchemesAsPrivileged([
  { scheme: IMAGE_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: false, corsEnabled: false } },
])

let mainWindow: BrowserWindow | null = null

function createWindow(): void {
  const window = new BrowserWindow(MAIN_WINDOW_OPTIONS)
  mainWindow = window
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.on('closed', () => {
    mainWindow = null
    app.quit()
  })

  const devServerUrl = process.env['ELECTRON_RENDERER_URL']
  const appPage = devServerUrl ?? pathToFileURL(join(import.meta.dirname, '../renderer/index.html')).href
  blockNavigationAwayFrom(window.webContents, appPage)
  void window.loadURL(appPage)
}

async function start(): Promise<void> {
  await app.whenReady()
  // macOS takes the dock icon from the app bundle, which in development is Electron's own; Windows uses the window icon.
  app.dock?.setIcon(APP_ICON_PATH)
  const userData = app.getPath('userData')
  const logger = createJsonLinesLogger({ filePath: join(userData, 'logs', 'cookbook.log'), now: () => new Date() })

  try {
    await applyPendingImport({ userData, now: () => new Date(), logger })
  } catch (error: unknown) {
    logger.error('pending import could not be applied', { cause: serializeError(error) })
    dialog.showErrorBox('Cookbook could not start', 'The imported cookbook could not be put in place. Close Cookbook and open it again to retry. See the log file for details.')
    app.quit()
    return
  }

  const importSession = createImportSession()

  const readerModule = join(import.meta.dirname, 'readerUtility.js')
  const reader = createUtilityReader({
    spawn: (onExit) => startReaderUtilityWorker(readerModule, onExit),
    pdfDeadlineMs: PDF_LIMITS.deadlineMs,
    itemDeadlineMs: OCR_LIMITS.itemDeadlineMs,
    reencodeDeadlineMs: IMAGE_LIMITS.reencodeDeadlineMs,
  })

  const readerLocation = locateReader({
    isPackaged: app.isPackaged,
    resourcesPath: process.resourcesPath,
    projectRoot: app.getAppPath(),
    platform: process.platform,
    arch: process.arch,
  })
  const handwritingTmpRoot = join(userData, 'reader-tmp')
  try {
    await rm(handwritingTmpRoot, { recursive: true, force: true, maxRetries: 5 })
  } catch (error: unknown) {
    logger.warn('handwriting temp folders not swept', { code: codeOf(error) })
  }
  const handwritingAvailability = await checkReaderAvailable(readerLocation)
  if (handwritingAvailability.kind === 'unavailable') logger.warn('handwriting reader unavailable', { reason: handwritingAvailability.reason })
  const handwriting =
    readerLocation === null
      ? UNAVAILABLE_HANDWRITING_PROCESS
      : createLlamaHandwritingReader({
          command: readerLocation.executable,
          leadingArgs: [],
          readerFolder: readerLocation.folder,
          tmpRoot: handwritingTmpRoot,
          deadlineMs: OCR_LIMITS.handwritingDeadlineMs,
          threads: handwritingThreads(availableParallelism()),
          platform: process.platform,
          environment: process.env,
          logger,
        })

  try {
    const db = openDatabase(liveCookbookPaths(userData).database)
    app.on('will-quit', () => db.close())
    const recipes = createSqliteRecipeRepository({ db, now: () => new Date() })
    const categories = createSqliteCategoryRepository(db)
    const imageFolders = imageFoldersUnder(userData)
    const imageStore = createFsImageStore({ folders: imageFolders, newId: randomUUID, logger })
    await cleanupImages({ recipes, categories, store: imageStore, logger })
    const operationGuard = createSingleFlight()
    const cookbookDialogs = createCookbookDialogs(() => mainWindow)
    Menu.setApplicationMenu(
      Menu.buildFromTemplate(
        appMenuTemplate(
          process.platform,
          createCookbookMenuActions({
            dialogs: cookbookDialogs,
            messages: cookbookDialogs,
            exportCookbook: createCookbookExporter({
              userData,
              guard: operationGuard,
              writeFile: createSqliteCookbookWriter({ db, storedImagesFolder: imageFolders.stored }),
              newTemporaryName: randomUUID,
            }),
            importCookbook: createCookbookImporter({ userData, guard: operationGuard, restore: restoreSqliteCookbookFile }),
            quit: () => app.quit(),
            logger,
            newRequestId: randomUUID,
            now: () => performance.now(),
          }),
        ),
      ),
    )
    protocol.handle(IMAGE_SCHEME, createImageProtocolHandler(imageFolders))
    registerHandlers(
      ipcMain,
      createHandlers({
        recipes,
        images: {
          store: imageStore,
          stager: createImageStager({ reencoder: reader, store: imageStore }),
          fetcher: createNetImageFetcher({
            fetch: importSession.fetch,
            clearSession: importSession.clearSession,
            logger,
            deadlineMs: IMAGE_LIMITS.downloadDeadlineMs,
            maxBytes: IMAGE_LIMITS.maxBytes,
            maxRedirects: IMAGE_LIMITS.maxRedirects,
          }),
        },
        categories,
        importing: {
          clipboard,
          filePicker: createDialogFilePicker(() => mainWindow),
          fileReader: createNodeFileReader(),
          pdfExtractor: reader,
          ocr: reader,
          handwriting,
          handwritingAvailability,
          now: () => performance.now(),
        },
        importGuard: operationGuard,
        logger,
        newRequestId: randomUUID,
      }),
    )
  } catch (error: unknown) {
    logger.error('startup failed', { cause: serializeError(error) })
    dialog.showErrorBox('Cookbook could not start', 'The recipe database could not be opened. See the log file for details.')
    app.quit()
    return
  }

  app.on('before-quit', () => {
    reader.shutdown()
    handwriting.shutdown()
  })
  createWindow()
}

if (holdsInstanceLock) {
  app.on('second-instance', () => {
    if (mainWindow === null) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  })
  void start()
} else {
  app.quit()
}
