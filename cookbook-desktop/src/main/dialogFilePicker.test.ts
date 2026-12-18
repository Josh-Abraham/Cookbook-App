import type { BrowserWindow, OpenDialogOptions } from 'electron'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDialogFilePicker } from './dialogFilePicker'

interface DialogCall {
  readonly window: unknown
  readonly options: OpenDialogOptions
}

interface DialogAnswer {
  readonly canceled: boolean
  readonly filePaths: string[]
}

const dialogState: { calls: DialogCall[]; answer: DialogAnswer } = vi.hoisted(() => ({ calls: [], answer: { canceled: false, filePaths: [] } }))

function isDialogOptions(value: object): value is OpenDialogOptions {
  return 'title' in value
}

vi.mock('electron', () => ({
  dialog: {
    showOpenDialog: (first: object, second?: OpenDialogOptions) => {
      if (second === undefined && isDialogOptions(first)) dialogState.calls.push({ window: null, options: first })
      else if (second !== undefined) dialogState.calls.push({ window: first, options: second })
      return Promise.resolve(dialogState.answer)
    },
  },
}))

const WINDOW: BrowserWindow = Object.create(null)

beforeEach(() => {
  dialogState.calls = []
  dialogState.answer = { canceled: false, filePaths: [] }
})

function lastCall(): DialogCall {
  const call = dialogState.calls.at(-1)
  if (call === undefined) throw new Error('no dialog was shown')
  return call
}

describe('createDialogFilePicker photos', () => {
  it('opens a multi-select dialog filtered to jpg, jpeg, png, webp and bmp only, modal to the main window', async () => {
    dialogState.answer = { canceled: false, filePaths: ['/a/1.png'] }
    await createDialogFilePicker(() => WINDOW).pickPhotos()
    expect(lastCall().window).toBe(WINDOW)
    expect(lastCall().options.properties).toEqual(expect.arrayContaining(['openFile', 'multiSelections']))
    const extensions = (lastCall().options.filters ?? []).flatMap((filter) => filter.extensions)
    expect([...extensions].sort()).toEqual(['bmp', 'jpeg', 'jpg', 'png', 'webp'])
  })

  it('returns every chosen path in the order the dialog gave', async () => {
    dialogState.answer = { canceled: false, filePaths: ['/a/IMG_10.png', '/a/IMG_2.png'] }
    expect(await createDialogFilePicker(() => WINDOW).pickPhotos()).toEqual([{ path: '/a/IMG_10.png' }, { path: '/a/IMG_2.png' }])
  })

  it('returns null when the dialog is cancelled, and when nothing is chosen', async () => {
    dialogState.answer = { canceled: true, filePaths: ['/a/IMG_1.png'] }
    expect(await createDialogFilePicker(() => WINDOW).pickPhotos()).toBeNull()
    dialogState.answer = { canceled: false, filePaths: [] }
    expect(await createDialogFilePicker(() => WINDOW).pickPhotos()).toBeNull()
  })

  it('still opens the dialog when there is no main window', async () => {
    dialogState.answer = { canceled: false, filePaths: ['/a/1.png'] }
    await createDialogFilePicker(() => null).pickPhotos()
    expect(lastCall().window).toBeNull()
  })
})

describe('createDialogFilePicker pdf', () => {
  it('still picks a single PDF', async () => {
    dialogState.answer = { canceled: false, filePaths: ['/a/recipe.pdf'] }
    expect(await createDialogFilePicker(() => WINDOW).pickPdf()).toEqual({ path: '/a/recipe.pdf' })
    expect(lastCall().options.properties).not.toContain('multiSelections')
  })
})
