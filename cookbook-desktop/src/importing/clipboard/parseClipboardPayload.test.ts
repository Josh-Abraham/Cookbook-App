import { describe, expect, it } from 'vitest'
import { AppError } from '../../errors/appError'
import { readImportFixture, recipeBlock } from '../../testSupport/importSupport'
import { parseClipboardPayload } from './parseClipboardPayload'

function rejection(text: string): AppError {
  try {
    parseClipboardPayload(text)
  } catch (error: unknown) {
    if (error instanceof AppError) return error
    throw error
  }
  throw new Error('expected the payload to be rejected')
}

describe('parseClipboardPayload (criteria 11, 12)', () => {
  it('reads the bookmarklet payload into its block strings', () => {
    const { blocks } = parseClipboardPayload(readImportFixture('clipboard-canadianliving.json'))
    expect(blocks.length).toBeGreaterThan(0)
    expect(blocks.every((block) => typeof block === 'string')).toBe(true)
  })

  it('accepts an empty array and surrounding whitespace', () => {
    expect(parseClipboardPayload('[]')).toEqual({ blocks: [], pageText: '' })
    expect(parseClipboardPayload(`\n ${JSON.stringify([recipeBlock()])} \n`)).toEqual({ blocks: [recipeBlock()], pageText: '' })
  })

  it('reads the current payload, blocks and page text', () => {
    expect(parseClipboardPayload(JSON.stringify({ blocks: [recipeBlock()], pageText: 'Servings\n6' }))).toEqual({
      blocks: [recipeBlock()],
      pageText: 'Servings\n6',
    })
  })

  it.each([
    ['empty', ''],
    ['whitespace', '  \n\t '],
    ['not JSON', 'hello world'],
    ['truncated JSON', '["abc'],
    ['an object of the wrong shape', '{"a":"b"}'],
    ['an object without page text', '{"blocks":["a"]}'],
    ['an object with non-string blocks', '{"blocks":[1],"pageText":""}'],
    ['a string', '"[]"'],
    ['null', 'null'],
    ['numbers in the array', '[1,2]'],
    ['nested arrays', '[["a"]]'],
    ['a mixed array', '["a", 1]'],
  ])('rejects %s with IMPORT_CLIPBOARD_INVALID', (_name, text) => {
    const error = rejection(text)
    expect(error.code).toBe('IMPORT_CLIPBOARD_INVALID')
    expect(error.status).toBe(400)
    expect(error.userMessage).toContain('Send to Cookbook')
  })

  it('accepts a payload of exactly 2,000,000 characters and rejects one more', () => {
    const exact = JSON.stringify(['x'.repeat(2_000_000 - 4)])
    expect(exact).toHaveLength(2_000_000)
    expect(parseClipboardPayload(exact).blocks).toHaveLength(1)
    expect(rejection(JSON.stringify(['x'.repeat(2_000_000 - 3)])).code).toBe('IMPORT_CLIPBOARD_INVALID')
  })

  it('checks the size before parsing, so oversized junk is reported as too large', () => {
    expect(rejection('x'.repeat(2_000_001)).message).toContain('too large')
  })
})
