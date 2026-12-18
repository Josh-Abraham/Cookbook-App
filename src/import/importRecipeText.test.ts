import { describe, expect, it } from 'vitest'
import { noPicture } from '../testSupport/imageDoubles'
import { NO_HANDWRITING, UNUSED_PREPARATION } from '../testSupport/imageSupport'
import type { ImportOutcome, PasteSource } from '../domain/importOutcome'
import { RECIPE_LIMITS } from '../domain/recipe'
import { AppError } from '../errors/appError'
import { extractPdfText } from '../reader/pdf/extractPdfText'
import { pageOfLines, pdfHeaderBytes, RECIPE_LINES, readPdfFixture, readPositionedFixture, readTextFixture } from '../testSupport/pdfSupport'
import { readImportFixture } from '../testSupport/importSupport'
import { importRecipeFromPaste, importRecipeFromPdf, importRecipeFromText } from './importRecipe'
import type { OcrReader } from './ocr/ocrPort'
import type { PdfPage } from './pdf/pdfPage'
import type { PdfTextExtractor } from './pdf/pdfTextExtractor'
import { errorOfFailure } from './pdf/pdfUnreadable'
import { createStageTimer } from './stageTimer'

function timer() {
  let now = 0
  return createStageTimer(() => (now += 5))
}

async function failureOf(work: () => unknown): Promise<AppError> {
  try {
    await work()
  } catch (error: unknown) {
    if (error instanceof AppError) return error
    throw error
  }
  throw new Error('expected a failure')
}

function extractorOf(pages: ReadonlyArray<PdfPage>): PdfTextExtractor & { readonly calls: number[] } {
  const calls: number[] = []
  return {
    calls,
    extract: (bytes) => {
      calls.push(bytes.byteLength)
      return Promise.resolve(pages)
    },
  }
}

const realExtractor: PdfTextExtractor = {
  async extract(bytes) {
    const result = await extractPdfText(bytes)
    if (!result.ok) throw errorOfFailure(result.failure, result.errorName)
    return result.pages
  },
}

function ocrFindingNoText(): OcrReader & { readonly pages: number[] } {
  const pages: number[] = []
  return {
    ...UNUSED_PREPARATION,
    pages,
    recognizeImage: () => Promise.reject(new Error('no image is read in these tests')),
    recognizePdfPage: (_bytes, pageNumber) => {
      pages.push(pageNumber)
      return Promise.resolve({ text: '', confidence: 0, passes: 3, prepareMs: 0, ocrMs: 0 })
    },
  }
}

function importPdf(extractor: PdfTextExtractor, bytes: Uint8Array = pdfHeaderBytes()) {
  const stages = timer()
  const ocr = ocrFindingNoText()
  return { run: () => importRecipeFromPdf({ extractor, ocr, ...NO_HANDWRITING, stages, onRead: () => undefined })(bytes), stages, ocrPages: ocr.pages }
}

function draftOfOutcome(outcome: ImportOutcome) {
  return outcome.draft
}

describe('importRecipeFromText', () => {
  it('turns recipe text into a complete draft and times parse_text', () => {
    const stages = timer()
    const outcome = importRecipeFromText({ stages })(readTextFixture('heading-variants.txt'))
    expect(outcome.kind).toBe('complete')
    expect(Object.keys(stages.durations())).toEqual(['parse_text'])
  })

  it.each(['hello', '', '   '])('fails with IMPORT_TEXT_NO_RECIPE for %j', async (text) => {
    const error = await failureOf(() => importRecipeFromText({ stages: timer() })(text))
    expect(error.code).toBe('IMPORT_TEXT_NO_RECIPE')
    expect(error.status).toBe(422)
  })

  it('cuts the draft to the save limits', () => {
    const ingredients = Array.from({ length: RECIPE_LIMITS.rows + 100 }, (_, index) => `${index + 1} cup flour`).join('\n')
    const draft = draftOfOutcome(importRecipeFromText({ stages: timer() })(`Big\nIngredients\n${ingredients}\nInstructions\nMix.`))
    expect(draft.ingredients).toHaveLength(RECIPE_LIMITS.rows)
  })

  it('cuts a very long step row to the row limit', () => {
    const step = `${'word '.repeat(RECIPE_LIMITS.rowChars)}end.`
    const draft = draftOfOutcome(importRecipeFromText({ stages: timer() })(`Soup\nIngredients\n1 onion\nInstructions\n${step}`))
    expect(draft.instructions[0]?.length).toBe(RECIPE_LIMITS.rowChars)
  })
})

describe('importRecipeFromPaste routing (A1)', () => {
  function paste(text: string) {
    const routed: PasteSource[] = []
    const stages = timer()
    return { routed, stages, run: () => importRecipeFromPaste({ stages, picture: noPicture, onRouted: (source) => routed.push(source) })(text) }
  }

  it('reads a Send to Cookbook payload through the structured path and says so', async () => {
    const attempt = paste(readImportFixture('clipboard-canadianliving.json'))
    const result = await attempt.run()
    expect(result.source).toBe('clipboard')
    expect(result.kind).toBe('complete')
    expect(attempt.routed).toEqual(['clipboard'])
    expect(Object.keys(attempt.stages.durations())).toEqual(['parse_clipboard', 'extract'])
  })

  it('reads a payload with leading whitespace through the structured path', async () => {
    const attempt = paste(`\n  \t${readImportFixture('clipboard-canadianliving.json')}`)
    expect((await attempt.run()).source).toBe('clipboard')
  })

  it('reads recipe text through the text path and says so', async () => {
    const attempt = paste(readTextFixture('no-headings.txt'))
    const result = await attempt.run()
    expect(result.source).toBe('text')
    expect(attempt.routed).toEqual(['text'])
    expect(Object.keys(attempt.stages.durations())).toEqual(['parse_clipboard', 'parse_text'])
  })

  it('gives IMPORT_TEXT_NO_RECIPE for text with no recipe', async () => {
    const attempt = paste('hello')
    expect((await failureOf(attempt.run)).code).toBe('IMPORT_TEXT_NO_RECIPE')
    expect(attempt.routed).toEqual(['text'])
  })

  it.each(['', '   \n\t', 'x'.repeat(2_000_001)])('rejects %j... as IMPORT_CLIPBOARD_INVALID before routing', async (text) => {
    const attempt = paste(text)
    expect((await failureOf(attempt.run)).code).toBe('IMPORT_CLIPBOARD_INVALID')
    expect(attempt.routed).toEqual([])
  })

  it('accepts text of exactly 2,000,000 characters into the text path', async () => {
    const attempt = paste('x'.repeat(2_000_000))
    expect((await failureOf(attempt.run)).code).toBe('IMPORT_TEXT_NO_RECIPE')
    expect(attempt.routed).toEqual(['text'])
  })

  it.each(['{}', '[1,2]', '[not json', '{"a":', '  [ "a", 1 ]'])('keeps %j on the structured path and rejects it as IMPORT_CLIPBOARD_INVALID', async (text) => {
    const attempt = paste(text)
    expect((await failureOf(attempt.run)).code).toBe('IMPORT_CLIPBOARD_INVALID')
    expect(attempt.routed).toEqual(['clipboard'])
  })

  it('never offers recipe text that starts with [ or { to the text parser', async () => {
    const attempt = paste('[Optional] 1 cup flour\nInstructions\nMix the flour well.')
    expect((await failureOf(attempt.run)).code).toBe('IMPORT_CLIPBOARD_INVALID')
    expect(attempt.routed).toEqual(['clipboard'])
  })

  it('reports a valid payload without a recipe as IMPORT_NO_RECIPE_FOUND', async () => {
    expect((await failureOf(paste('["{\\"@type\\":\\"Article\\"}"]').run)).code).toBe('IMPORT_NO_RECIPE_FOUND')
  })
})

describe('importRecipeFromPdf (criteria 1, 8, A10, A24)', () => {
  it('turns recipe lines into a draft and times extract_pdf then parse_text', async () => {
    const extractor = extractorOf([pageOfLines(RECIPE_LINES)])
    const attempt = importPdf(extractor)
    const outcome = await attempt.run()
    expect(outcome.kind).toBe('complete')
    expect(outcome.draft.title).toBe('Pancakes')
    expect(Object.keys(attempt.stages.durations())).toEqual(['extract_pdf', 'parse_text'])
  })

  it('rejects bytes with no %PDF- header before extraction', async () => {
    const extractor = extractorOf([pageOfLines(RECIPE_LINES)])
    const error = await failureOf(importPdf(extractor, new TextEncoder().encode('<html>not a pdf</html>')).run)
    expect(error.code).toBe('IMPORT_PDF_UNREADABLE')
    expect(error.message).toContain('not a PDF')
    expect(extractor.calls).toEqual([])
  })

  it('rejects empty bytes before extraction', async () => {
    const extractor = extractorOf([])
    expect((await failureOf(importPdf(extractor, new Uint8Array(0)).run)).code).toBe('IMPORT_PDF_UNREADABLE')
    expect(extractor.calls).toEqual([])
  })

  it('accepts the header anywhere inside the first 1024 bytes', async () => {
    const extractor = extractorOf([pageOfLines(RECIPE_LINES)])
    const bytes = new Uint8Array(1024)
    bytes.fill(32)
    bytes.set(new TextEncoder().encode('%PDF-'), 1019)
    await importPdf(extractor, bytes).run()
    expect(extractor.calls).toHaveLength(1)
  })

  it('rejects a header that starts at byte 1020 and is cut off by the 1024 byte window', async () => {
    const extractor = extractorOf([pageOfLines(RECIPE_LINES)])
    const bytes = new Uint8Array(2048)
    bytes.fill(32)
    bytes.set(new TextEncoder().encode('%PDF-'), 1020)
    expect((await failureOf(importPdf(extractor, bytes).run)).code).toBe('IMPORT_PDF_UNREADABLE')
    expect(extractor.calls).toEqual([])
  })

  it('rejects a header after the first 1024 bytes', async () => {
    const extractor = extractorOf([pageOfLines(RECIPE_LINES)])
    const bytes = new Uint8Array(2048)
    bytes.fill(32)
    bytes.set(new TextEncoder().encode('%PDF-'), 1500)
    expect((await failureOf(importPdf(extractor, bytes).run)).code).toBe('IMPORT_PDF_UNREADABLE')
  })

  it('reports 99 readable characters as no readable text', async () => {
    const error = await failureOf(importPdf(extractorOf([pageOfLines(['a'.repeat(99)])])).run)
    expect(error.code).toBe('IMPORT_OCR_NO_TEXT')
    expect(error.status).toBe(422)
  })

  it('does not report 100 readable characters as no readable text', async () => {
    const error = await failureOf(importPdf(extractorOf([pageOfLines(['a'.repeat(100)])])).run)
    expect(error.code).toBe('IMPORT_TEXT_NO_RECIPE')
  })

  it('does not count whitespace toward the 100 characters', async () => {
    const spaced = `${'a'.repeat(50)}${' '.repeat(200)}${'b'.repeat(49)}`
    expect((await failureOf(importPdf(extractorOf([pageOfLines([spaced])])).run)).code).toBe('IMPORT_OCR_NO_TEXT')
  })

  it('reports no text at all, even after trying to read the pages as scans, as no readable text', async () => {
    const attempt = importPdf(extractorOf([pageOfLines([]), pageOfLines([], 2)]))
    expect((await failureOf(attempt.run)).code).toBe('IMPORT_OCR_NO_TEXT')
    expect(attempt.ocrPages).toEqual([1, 2])
  })

  it('counts readable characters after noise removal, so repeated headers, footers and page numbers alone are no readable text', async () => {
    const pages = [1, 2, 3, 4, 5].map((number) =>
      pageOfLines(['Banana Bread Website Header Line That Repeats', `Page ${number} of 5`, 'https://www.example.com/banana-bread', 'Print Recipe'], number),
    )
    expect((await failureOf(importPdf(extractorOf(pages)).run)).code).toBe('IMPORT_OCR_NO_TEXT')
  })

  it('reports enough text without a recipe as IMPORT_TEXT_NO_RECIPE, not as no readable text', async () => {
    const lines = Array.from({ length: 6 }, () => 'Hello there this is a note about the meeting')
    expect((await failureOf(importPdf(extractorOf([pageOfLines(lines)])).run)).code).toBe('IMPORT_TEXT_NO_RECIPE')
  })

  it('lets an extractor failure through untouched and records only extract_pdf', async () => {
    const failing: PdfTextExtractor = { extract: () => Promise.reject(errorOfFailure('password', 'PasswordException')) }
    const attempt = importPdf(failing)
    const error = await failureOf(attempt.run)
    expect(error.code).toBe('IMPORT_PDF_UNREADABLE')
    expect(error.message).toContain('password-protected')
    expect(Object.keys(attempt.stages.durations())).toEqual(['extract_pdf'])
  })
})

describe('importRecipeFromPdf with the generated fixtures and real pdf.js', () => {
  it('reads the single-column recipe with title, yield, ingredients and instructions', async () => {
    const outcome = await importPdf(realExtractor, readPdfFixture('single-column.pdf')).run()
    expect(outcome.draft.title).not.toBe('')
    expect(outcome.draft.ingredients.length).toBeGreaterThan(2)
    expect(outcome.draft.instructions.length).toBeGreaterThan(1)
    expect(outcome.kind).toBe('complete')
  })

  it('reads the two-column recipe with ingredients from the left column and steps from the right', async () => {
    const outcome = await importPdf(realExtractor, readPdfFixture('two-column.pdf')).run()
    expect(outcome.kind).toBe('complete')
    expect(outcome.draft.ingredients.length).toBeGreaterThan(2)
    expect(outcome.draft.instructions.length).toBeGreaterThan(1)
    expect(outcome.draft.ingredients.join(' ')).toMatch(/\d/)
  })

  it('reads the numbered no-headings recipe', async () => {
    const outcome = await importPdf(realExtractor, readPdfFixture('no-headings-numbered.pdf')).run()
    expect(outcome.draft.ingredients.length).toBeGreaterThan(1)
    expect(outcome.draft.instructions.length).toBeGreaterThan(1)
    expect(outcome.draft.instructions.every((row) => !/^\d+[.)]\s/.test(row))).toBe(true)
  })

  it('removes the website print header, footer, urls and page numbers', async () => {
    const outcome = await importPdf(realExtractor, readPdfFixture('website-print.pdf')).run()
    const rows = [outcome.draft.title, ...outcome.draft.ingredients, ...outcome.draft.instructions].join('\n')
    expect(rows).not.toMatch(/https?:\/\/|www\.|Page \d+ of \d+|Print Recipe|Jump to Recipe/i)
    expect(outcome.draft.title).not.toBe('')
  })

  it('reports an image-only PDF whose pages read as empty as no readable text', async () => {
    const attempt = importPdf(realExtractor, readPdfFixture('image-only.pdf'))
    expect((await failureOf(attempt.run)).code).toBe('IMPORT_OCR_NO_TEXT')
    expect(attempt.ocrPages).toEqual([1])
  })

  it('reports a truncated PDF as unreadable', async () => {
    const error = await failureOf(importPdf(realExtractor, readPdfFixture('corrupt.pdf')).run)
    expect(error.code).toBe('IMPORT_PDF_UNREADABLE')
    expect(error.message).toContain('damaged')
  })

  it('refuses 31 pages with the page-count reason', async () => {
    const error = await failureOf(importPdf(realExtractor, readPdfFixture('thirty-one-pages.pdf')).run)
    expect(error.code).toBe('IMPORT_PDF_UNREADABLE')
    expect(error.message).toContain('more than 30 pages')
  })
})

describe('importRecipeFromPdf with positioned pages (criterion 2, A15)', () => {
  it('keeps each quantity with its ingredient name from a table', async () => {
    const fixture = readPositionedFixture('ingredient-table-shuffled.json')
    const outcome = await importPdf(extractorOf(fixture.pages), pdfHeaderBytes()).run()
    expect(outcome.draft.ingredients).toEqual([
      '1 cup all-purpose flour',
      '2 tsp baking powder',
      '1/2 tsp salt',
      '2 eggs',
      '1 cup milk',
      '3 Tbsp melted butter',
      '1 Tbsp sugar',
      '1 tsp vanilla',
    ])
  })

  it('reads two columns left first and puts the method rows in the instructions', async () => {
    const fixture = readPositionedFixture('two-columns-shuffled.json')
    const outcome = await importPdf(extractorOf(fixture.pages), pdfHeaderBytes()).run()
    expect(outcome.draft.title).toBe('Vegan Chili')
    expect(outcome.draft.ingredients).toEqual(['1 Tbsp olive oil', '1 large onion', '4 cloves garlic', '1 tsp chili powder', '2 tsp hot sauce', '1 can tomatoes'])
    expect(outcome.draft.instructions.slice(0, 6)).toEqual([
      'Heat the oil in a large pot.',
      'Add the onion and garlic.',
      'Cook until softened.',
      'Add the chili powder.',
      'Stir in the tomatoes.',
      'Simmer for 25 minutes.',
    ])
  })

  it('reads yield and total time from a "Serves: 8   Total time: 50 min" line spanning two cells', async () => {
    const fixture = readPositionedFixture('two-columns-shuffled.json')
    const outcome = await importPdf(extractorOf(fixture.pages), pdfHeaderBytes()).run()
    expect(outcome.draft.yield).toMatch(/^(Serves )?8$/)
    expect(outcome.draft.totalTime).toBe('50 min')
  })

  it('joins a step wrapped over two lines in a single column', async () => {
    const fixture = readPositionedFixture('single-column-shuffled.json')
    const outcome = await importPdf(extractorOf(fixture.pages), pdfHeaderBytes()).run()
    expect(outcome.draft.instructions[0]).toBe('Boil the water in a large pot over high heat for ten minutes.')
  })
})
