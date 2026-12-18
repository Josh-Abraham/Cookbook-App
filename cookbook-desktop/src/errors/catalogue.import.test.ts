import { describe, expect, it } from 'vitest'
import { ERRORS } from './catalogue'

describe('import catalogue entries', () => {
  it.each([
    ['IMPORT_CLIPBOARD_INVALID', 400],
    ['IMPORT_BUSY', 409],
    ['IMPORT_NO_RECIPE_FOUND', 422],
  ] as const)('%s has status %i and a matching code', (name, status) => {
    expect(ERRORS[name].status).toBe(status)
    expect(ERRORS[name].code).toBe(name)
    expect(ERRORS[name].userMessage).toBeTruthy()
  })

  it('never puts a URL placeholder in a message', () => {
    for (const definition of Object.values(ERRORS)) {
      const placeholders = [...`${definition.message} ${definition.userMessage ?? ''}`.matchAll(/\{(\w+)\}/g)].map((match) => match[1])
      for (const placeholder of placeholders) expect(['issues', 'reason', 'id', 'found', 'supported', 'thing', 'name']).toContain(placeholder)
    }
  })

  it('points bad-clipboard users at the Send to Cookbook bookmark', () => {
    expect(ERRORS.IMPORT_CLIPBOARD_INVALID.userMessage).toContain('Send to Cookbook')
    expect(ERRORS.IMPORT_NO_RECIPE_FOUND.userMessage).toContain('If you can see the recipe in your browser, use Send to Cookbook.')
  })

  it('tells a busy user Cookbook is still busy and to try again in a few seconds', () => {
    expect(ERRORS.IMPORT_BUSY.userMessage).toMatch(/still busy/i)
    expect(ERRORS.IMPORT_BUSY.userMessage).toMatch(/try again in a few seconds/i)
  })
})

describe('slice 3 catalogue entries', () => {
  it.each([
    ['IMPORT_PDF_UNREADABLE', 422],
    ['IMPORT_TEXT_NO_RECIPE', 422],
  ] as const)('%s has status %i, a matching code and a user message', (name, status) => {
    expect(ERRORS[name].status).toBe(status)
    expect(ERRORS[name].code).toBe(name)
    expect(ERRORS[name].userMessage).toBeTruthy()
  })

  it('words the clipboard message for both copied text and the bookmark', () => {
    expect(ERRORS.IMPORT_CLIPBOARD_INVALID.userMessage).toMatch(/recipe text/i)
    expect(ERRORS.IMPORT_CLIPBOARD_INVALID.userMessage).toContain('Send to Cookbook')
  })
})
