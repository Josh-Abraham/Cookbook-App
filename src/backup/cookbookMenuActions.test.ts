import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppError } from '../errors/appError'
import { ERRORS } from '../errors/catalogue'
import { openTempCookbook, populate } from '../testSupport/cookbookSupport'
import type { TestCookbook } from '../testSupport/cookbookSupport'
import { capturingLogger } from '../testSupport/fixtures'
import type { CapturingLogger } from '../testSupport/fixtures'
import { IMPORT_READY_MESSAGE, createCookbookMenuActions } from './cookbookMenuActions'
import type { CookbookMenuActions } from './cookbookMenuActions'
import type { CookbookExportSummary, CookbookImportSummary } from './cookbookPorts'

let events: string[]
let logger: CapturingLogger
let exportResult: () => Promise<CookbookExportSummary>
let importResult: () => Promise<CookbookImportSummary>
let exportChoice: string | null
let importChoice: string | null
let actions: CookbookMenuActions
let clock: number

beforeEach(() => {
  events = []
  logger = capturingLogger()
  exportChoice = '/chosen/export.cookbook'
  importChoice = '/chosen/import.cookbook'
  clock = 1000
  exportResult = () => Promise.resolve({ recipes: 2, pictures: 1, missingPictures: 0 })
  importResult = () => Promise.resolve({ recipes: 2, pictures: 1, droppedPictures: 0 })
  actions = createCookbookMenuActions({
    dialogs: {
      chooseExportTarget: () => Promise.resolve(exportChoice),
      chooseImportSource: () => Promise.resolve(importChoice),
    },
    messages: {
      showInfo: (text) => {
        events.push(`info:${text}`)
        return Promise.resolve()
      },
      showError: (text) => {
        events.push(`error:${text}`)
        return Promise.resolve()
      },
    },
    exportCookbook: () => {
      events.push('export')
      return exportResult()
    },
    importCookbook: () => {
      events.push('import')
      return importResult()
    },
    quit: () => events.push('quit'),
    logger,
    newRequestId: () => 'req-1',
    now: () => (clock += 7),
  })
})

describe('cancelled dialogs', () => {
  it('do nothing for export', async () => {
    exportChoice = null
    await actions.exportCookbook()
    expect(events).toEqual([])
    expect(logger.entries).toEqual([])
  })

  it('do nothing for import and never quit', async () => {
    importChoice = null
    await actions.importCookbook()
    expect(events).toEqual([])
    expect(logger.entries).toEqual([])
  })
})

describe('export', () => {
  it('says how many recipes were exported', async () => {
    exportResult = () => Promise.resolve({ recipes: 2, pictures: 1, missingPictures: 0 })
    await actions.exportCookbook()
    expect(events).toEqual(['export', 'info:Exported 2 recipes.'])
  })

  it.each([
    [1, 'Exported 1 recipe.'],
    [0, 'Exported 0 recipes.'],
  ])('uses the right plural for %i recipes', async (recipes, message) => {
    exportResult = () => Promise.resolve({ recipes, pictures: 0, missingPictures: 0 })
    await actions.exportCookbook()
    expect(events).toEqual(['export', `info:${message}`])
  })

  it('logs one info line with counts and a duration, and a warn with the count only when pictures were missing', async () => {
    exportResult = () => Promise.resolve({ recipes: 3, pictures: 1, missingPictures: 2 })
    await actions.exportCookbook()
    const info = logger.entries.filter((entry) => entry.level === 'info')
    expect(info).toHaveLength(1)
    expect(info[0]?.fields).toMatchObject({ recipes: 3, pictures: 1 })
    expect(info[0]?.fields).toHaveProperty('duration_ms')
    const warns = logger.entries.filter((entry) => entry.level === 'warn')
    expect(warns).toHaveLength(1)
    expect(warns[0]?.fields).toMatchObject({ missingPictures: 2 })
    expect(JSON.stringify(logger.entries)).not.toContain('/chosen')
  })

  it('logs no warn when nothing was missing', async () => {
    await actions.exportCookbook()
    expect(logger.entries.filter((entry) => entry.level === 'warn')).toEqual([])
  })

  it('shows the error user message, logs the failure once and shows no success message', async () => {
    exportResult = () => Promise.reject(new AppError(ERRORS.COOKBOOK_EXPORT_TARGET_INVALID))
    await actions.exportCookbook()
    expect(events).toEqual(['export', `error:${ERRORS.COOKBOOK_EXPORT_TARGET_INVALID.userMessage}`])
    expect(logger.entries.filter((entry) => entry.level === 'warn' || entry.level === 'error')).toHaveLength(1)
  })

  it('shows the busy message when another operation is running', async () => {
    exportResult = () => Promise.reject(new AppError(ERRORS.IMPORT_BUSY))
    await actions.exportCookbook()
    expect(events).toContain('error:Cookbook is still busy. Try again in a few seconds.')
  })

  it('shows the generic message for an error outside the catalogue and logs it at error level', async () => {
    exportResult = () => Promise.reject(new Error('something odd'))
    await actions.exportCookbook()
    expect(events).toEqual(['export', `error:${ERRORS.INTERNAL_ERROR.userMessage}`])
    expect(logger.entries.filter((entry) => entry.level === 'error')).toHaveLength(1)
  })
})

describe('import', () => {
  it('shows the ready message and only then quits', async () => {
    await actions.importCookbook()
    expect(events).toEqual(['import', `info:${IMPORT_READY_MESSAGE}`, 'quit'])
    expect(IMPORT_READY_MESSAGE).toBe('Import ready. Cookbook will close now. Open it again to see your recipes.')
  })

  it('logs counts and a duration, and a warn with the count only when pictures were dropped', async () => {
    importResult = () => Promise.resolve({ recipes: 5, pictures: 2, droppedPictures: 3 })
    await actions.importCookbook()
    expect(logger.entries.filter((entry) => entry.level === 'info')[0]?.fields).toMatchObject({ recipes: 5, pictures: 2 })
    expect(logger.entries.filter((entry) => entry.level === 'warn')[0]?.fields).toMatchObject({ droppedPictures: 3 })
    expect(JSON.stringify(logger.entries)).not.toContain('/chosen')
  })

  it('shows the not-a-cookbook message, never quits and logs once when the file is rejected', async () => {
    importResult = () => Promise.reject(new AppError(ERRORS.COOKBOOK_FILE_INVALID, { cause: { reason: 'marker' } }))
    await actions.importCookbook()
    expect(events).toEqual(['import', "error:That file isn't a cookbook export."])
    expect(logger.entries.filter((entry) => entry.level === 'warn' || entry.level === 'error')).toHaveLength(1)
  })

  it('does not quit when the dialog itself fails', async () => {
    const failing = createCookbookMenuActions({
      dialogs: { chooseExportTarget: () => Promise.reject(new Error('dialog')), chooseImportSource: () => Promise.reject(new Error('dialog')) },
      messages: { showInfo: () => Promise.resolve(), showError: (text) => Promise.resolve(void events.push(`error:${text}`)) },
      exportCookbook: () => Promise.reject(new Error('unused')),
      importCookbook: () => Promise.reject(new Error('unused')),
      quit: () => events.push('quit'),
      logger,
      newRequestId: () => 'r',
      now: () => 0,
    })
    await failing.importCookbook()
    expect(events).toEqual([`error:${ERRORS.INTERNAL_ERROR.userMessage}`])
  })
})

describe('logs of real failures carry no paths, file names or recipe text', () => {
  let cookbook: TestCookbook

  beforeEach(() => {
    cookbook = openTempCookbook()
    populate(cookbook)
  })
  afterEach(() => {
    cookbook.close()
    cookbook.directory.remove()
  })

  function actionsOver(target: string, source: string): CookbookMenuActions {
    return createCookbookMenuActions({
      dialogs: { chooseExportTarget: () => Promise.resolve(target), chooseImportSource: () => Promise.resolve(source) },
      messages: { showInfo: () => Promise.resolve(), showError: () => Promise.resolve() },
      exportCookbook: cookbook.export,
      importCookbook: cookbook.import,
      quit: () => undefined,
      logger,
      newRequestId: () => 'r',
      now: () => 0,
    })
  }

  function expectCleanLogs(...secrets: string[]): void {
    const text = JSON.stringify(logger.entries)
    for (const secret of secrets) expect(text, secret).not.toContain(secret)
  }

  it('when the export cannot be moved into place', async () => {
    const target = join(cookbook.directory.path, 'secret-folder-name')
    mkdirSync(target)
    await actionsOver(target, 'unused').exportCookbook()
    expect(logger.entries.some((entry) => entry.level === 'error' || entry.level === 'warn')).toBe(true)
    expectCleanLogs('secret-folder-name', cookbook.directory.path)
  })

  it('when the export target is inside the data folder', async () => {
    const target = join(cookbook.userData, 'secret-export-name.cookbook')
    await actionsOver(target, 'unused').exportCookbook()
    expectCleanLogs('secret-export-name', cookbook.userData)
  })

  it('when the import file is not a cookbook export', async () => {
    const source = join(cookbook.directory.path, 'secret-source-name.cookbook')
    await actionsOver('unused', source).importCookbook()
    expectCleanLogs('secret-source-name', cookbook.directory.path, 'Stew')
  })

  it('when the export target folder does not exist', async () => {
    const target = join(cookbook.directory.path, 'secret-missing-folder', 'x.cookbook')
    await actionsOver(target, 'unused').exportCookbook()
    expectCleanLogs('secret-missing-folder', cookbook.directory.path)
  })
})
