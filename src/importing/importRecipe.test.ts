import { describe, expect, it } from 'vitest'
import { AppError } from '../errors/appError'
import { readImportFixture, recipeBlock } from '../testSupport/importSupport'
import { noPicture } from '../testSupport/imageDoubles'
import { importRecipeFromClipboard } from './importRecipe'
import { createStageTimer } from './stageTimer'

function timer() {
  let now = 0
  return createStageTimer(() => (now += 5))
}

async function codeOf(work: Promise<unknown> | (() => unknown)): Promise<string> {
  try {
    await (typeof work === 'function' ? work() : work)
  } catch (error: unknown) {
    if (error instanceof AppError) return error.code
    throw error
  }
  throw new Error('expected a failure')
}

describe('importRecipeFromClipboard', () => {
  it('imports the Canadian Living payload with 16 ingredients and 9 instruction rows', async () => {
    const outcome = await importRecipeFromClipboard({ stages: timer(), picture: noPicture })(readImportFixture('clipboard-canadianliving.json'))
    expect(outcome.kind).toBe('complete')
    expect(outcome.draft.ingredients).toHaveLength(16)
    expect(outcome.draft.instructions).toHaveLength(9)
  })

  it('returns a partial outcome rather than failing', async () => {
    const text = JSON.stringify([recipeBlock({ recipeIngredient: undefined })])
    await expect(importRecipeFromClipboard({ stages: timer(), picture: noPicture })(text)).resolves.toMatchObject({ kind: 'partial', missing: ['ingredients'] })
  })

  it('times the parse and extract stages', async () => {
    const stages = timer()
    await importRecipeFromClipboard({ stages, picture: noPicture })(JSON.stringify([recipeBlock()]))
    expect(Object.keys(stages.durations()).sort()).toEqual(['extract', 'parse_clipboard'])
  })

  it.each(['', 'hello', '{}', '[1]'])('rejects the bad clipboard text %j', async (text) => {
    await expect(codeOf(() => importRecipeFromClipboard({ stages: timer(), picture: noPicture })(text))).resolves.toBe('IMPORT_CLIPBOARD_INVALID')
  })

  it('reports a valid payload without a recipe as IMPORT_NO_RECIPE_FOUND', async () => {
    for (const text of ['[]', '["{}"]', JSON.stringify([JSON.stringify({ '@type': 'Article' })])]) {
      await expect(codeOf(() => importRecipeFromClipboard({ stages: timer(), picture: noPicture })(text))).resolves.toBe('IMPORT_NO_RECIPE_FOUND')
    }
  })
})
