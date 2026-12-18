import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createHandlers } from '../ipc/handlers'
import type { Handlers } from '../ipc/handlers'
import { openTempCookbook, populate } from '../testSupport/cookbookSupport'
import type { TestCookbook } from '../testSupport/cookbookSupport'
import { UNUSED_IMAGES } from '../testSupport/imageDoubles'
import { capturingLogger } from '../testSupport/fixtures'
import { UNUSED_IMPORTING } from '../testSupport/handlerSupport'
import { deferred } from '../testSupport/importSupport'
import type { Deferred } from '../testSupport/importSupport'

let cookbook: TestCookbook
let heldClipboard: Deferred<string>
let handlers: Handlers

beforeEach(() => {
  cookbook = openTempCookbook()
  populate(cookbook)
  heldClipboard = deferred<string>()
  handlers = createHandlers({
    recipes: cookbook.store.recipes,
    images: UNUSED_IMAGES,
    categories: cookbook.store.categories,
    importing: { ...UNUSED_IMPORTING, clipboard: { readText: () => heldClipboard.promise, writeText: () => Promise.resolve() } },
    importGuard: cookbook.guard,
    logger: capturingLogger(),
    newRequestId: () => 'req',
  })
})
afterEach(() => {
  cookbook.close()
  cookbook.directory.remove()
})

function target(name: string): string {
  return join(cookbook.directory.path, name)
}

describe('one export, import or recipe import at a time', () => {
  it('rejects an import and a recipe import while an export runs, then allows them again', async () => {
    const exporting = cookbook.export(target('a.cookbook'))
    await expect(cookbook.import(target('a.cookbook'))).rejects.toMatchObject({ code: 'IMPORT_BUSY' })
    const recipeImport = await handlers.recipesImportFromClipboard()
    expect(recipeImport).toMatchObject({ ok: false, error: { code: 'IMPORT_BUSY' } })
    await exporting
    await expect(cookbook.export(target('b.cookbook'))).resolves.toMatchObject({ recipes: 4 })
  })

  it('rejects an export and an import while a recipe import runs', async () => {
    const pasting = handlers.recipesImportFromClipboard()
    await expect(cookbook.export(target('a.cookbook'))).rejects.toMatchObject({ code: 'IMPORT_BUSY', userMessage: 'Cookbook is still busy. Try again in a few seconds.' })
    await expect(cookbook.import(target('a.cookbook'))).rejects.toMatchObject({ code: 'IMPORT_BUSY' })
    heldClipboard.resolve('')
    await pasting
    await expect(cookbook.export(target('b.cookbook'))).resolves.toMatchObject({ recipes: 4 })
  })

  it('rejects a second export and a recipe import while an import runs', async () => {
    const source = target('src.cookbook')
    await cookbook.export(source)
    const importing = cookbook.import(source)
    await expect(cookbook.export(target('b.cookbook'))).rejects.toMatchObject({ code: 'IMPORT_BUSY' })
    expect(await handlers.recipesImportFromClipboard()).toMatchObject({ ok: false, error: { code: 'IMPORT_BUSY' } })
    await importing
  })
})
