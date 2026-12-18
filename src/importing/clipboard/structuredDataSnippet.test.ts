import { runInNewContext } from 'node:vm'
import { Script } from 'node:vm'
import { describe, expect, it } from 'vitest'
import { deferred, jsonLd, recipeBlock, recipeNode } from '../../testSupport/importSupport'
import { parseClipboardPayload } from './parseClipboardPayload'
import { extractRecipeDraft } from './extractRecipeDraft'
import { BOOKMARKLET_MESSAGES, SNIPPET_LIMITS, bookmarkletUrl, pickRecipeBlocks } from './structuredDataSnippet'

const SELECTOR = 'script[type="application/ld+json"]'

interface FakeDocument {
  querySelectorAll(selector: string): Array<{ textContent: string | null }>
  body: { innerText: string }
}

function documentOf(scripts: readonly (string | null)[], pageText = ''): FakeDocument {
  return {
    querySelectorAll: (selector) => (selector === SELECTOR ? scripts.map((textContent) => ({ textContent })) : []),
    body: { innerText: pageText },
  }
}

async function settleTasks(): Promise<void> {
  await new Promise<void>((resolve) => setImmediate(resolve))
}

describe('pickRecipeBlocks (amendment K)', () => {
  const limits = SNIPPET_LIMITS

  it('has the specified caps', () => {
    expect(SNIPPET_LIMITS).toEqual({ maxBlockChars: 1_000_000, maxPayloadChars: 2_000_000, maxPageTextChars: 100_000 })
  })

  it('keeps only parseable blocks that contain a Recipe, in every JSON-LD shape', () => {
    const wanted = [
      recipeBlock(),
      jsonLd([recipeNode()]),
      jsonLd({ '@graph': [{ '@type': 'Article' }, recipeNode()] }),
      jsonLd({ '@type': ['Recipe', 'Thing'] }),
    ]
    const unwanted = ['{broken', jsonLd({ '@type': 'Article', description: 'Recipe' }), jsonLd({ '@type': 'recipe' }), jsonLd(null), '']
    const picked = pickRecipeBlocks([unwanted[0] ?? '', wanted[0] ?? '', ...unwanted.slice(1), ...wanted.slice(1)], limits)
    expect(picked.blocks).toEqual(wanted)
    expect(picked.tooLarge).toBe(false)
  })

  it('returns nothing and is not too large for a page without a Recipe', () => {
    expect(pickRecipeBlocks([jsonLd({ '@type': 'Article' })], limits)).toEqual({ blocks: [], tooLarge: false })
  })

  it('keeps a block exactly at the block cap and drops one char more as too large', () => {
    const small = { maxBlockChars: 200, maxPayloadChars: 10_000, maxPageTextChars: 100 }
    const base = jsonLd({ '@type': 'Recipe', name: '' }).length
    const exact = jsonLd({ '@type': 'Recipe', name: 'x'.repeat(small.maxBlockChars - base) })
    expect(exact).toHaveLength(small.maxBlockChars)
    expect(pickRecipeBlocks([exact], small)).toEqual({ blocks: [exact], tooLarge: false })
    expect(pickRecipeBlocks([`${exact} `], small)).toEqual({ blocks: [], tooLarge: true })
  })

  it('stops adding blocks at the payload cap and reports it', () => {
    const small = { maxBlockChars: 1000, maxPayloadChars: 1000, maxPageTextChars: 100 }
    const base = jsonLd({ '@type': 'Recipe', name: '' }).length
    const block = jsonLd({ '@type': 'Recipe', name: 'x'.repeat(600 - base) })
    expect(pickRecipeBlocks([block, block], small)).toEqual({ blocks: [block], tooLarge: true })
  })
})

describe('bookmarklet URL (criterion 13, amendment O)', () => {
  const body = bookmarkletUrl().slice('javascript:'.length)

  it('is a javascript: URL on one line with no comments', () => {
    expect(bookmarkletUrl().startsWith('javascript:')).toBe(true)
    expect(body).not.toMatch(/[\n\r\t]/)
    expect(body).not.toContain('//')
    expect(body).not.toContain('/*')
  })

  it('is a single expression', () => {
    expect(() => new Script(`(${body})`)).not.toThrow()
  })

  function run(document: FakeDocument, writeText: (text: string) => Promise<void>) {
    const alerts: string[] = []
    runInNewContext(body, { document, navigator: { clipboard: { writeText } }, alert: (message: string) => alerts.push(message) })
    return alerts
  }

  it('copies the Recipe blocks and alerts only after the clipboard write has settled', async () => {
    const written: string[] = []
    const pending = deferred<void>()
    const alerts = run(documentOf([recipeBlock({ name: 'Copied' }), jsonLd({ '@type': 'Article' })]), (text) => {
      written.push(text)
      return pending.promise
    })
    await settleTasks()
    expect(written).toHaveLength(1)
    expect(alerts).toEqual([])
    pending.resolve()
    await settleTasks()
    expect(alerts).toEqual([BOOKMARKLET_MESSAGES.copied])
    expect(BOOKMARKLET_MESSAGES.copied).toBe('Recipe copied. Switch to Cookbook and click Paste.')
    expect(JSON.parse(written[0] ?? '')).toEqual({ blocks: [recipeBlock({ name: 'Copied' })], pageText: '' })
  })

  it('writes a payload the app can read back into the same recipe', async () => {
    const written: string[] = []
    run(documentOf([recipeBlock({ name: 'Round trip' })]), (text) => {
      written.push(text)
      return Promise.resolve()
    })
    await settleTasks()
    const { blocks, pageText } = parseClipboardPayload(written[0] ?? '')
    expect(extractRecipeDraft(blocks, pageText)).toMatchObject({ kind: 'complete', draft: { title: 'Round trip' } })
  })

  it('copies the page text next to the blocks, cut at the page-text cap', async () => {
    const written: string[] = []
    const pageText = 'Servings\n6\n'.repeat(SNIPPET_LIMITS.maxPageTextChars)
    run(documentOf([recipeBlock()], pageText), (text) => {
      written.push(text)
      return Promise.resolve()
    })
    await settleTasks()
    const payload = parseClipboardPayload(written[0] ?? '')
    expect(payload.pageText).toBe(pageText.slice(0, SNIPPET_LIMITS.maxPageTextChars))
  })

  it('copies the blocks without page text when the page text would push the payload over the cap', async () => {
    const written: string[] = []
    const nearlyFull = recipeBlock({ name: 'x'.repeat(SNIPPET_LIMITS.maxBlockChars - 200) })
    const alerts = run(documentOf([nearlyFull, recipeBlock({ name: 'y'.repeat(SNIPPET_LIMITS.maxBlockChars - 200) })], '"'.repeat(SNIPPET_LIMITS.maxPageTextChars)), (text) => {
      written.push(text)
      return Promise.resolve()
    })
    await settleTasks()
    expect(alerts).toEqual([BOOKMARKLET_MESSAGES.copied])
    expect(parseClipboardPayload(written[0] ?? '').pageText).toBe('')
  })

  it('alerts "No recipe found" and copies nothing when the page has no Recipe', async () => {
    const written: string[] = []
    const alerts = run(documentOf([jsonLd({ '@type': 'Article' }), '{bad']), (text) => {
      written.push(text)
      return Promise.resolve()
    })
    await settleTasks()
    expect(alerts).toEqual([BOOKMARKLET_MESSAGES.noRecipe])
    expect(BOOKMARKLET_MESSAGES.noRecipe).toBe('No recipe found on this page.')
    expect(written).toEqual([])
  })

  it('alerts "Could not copy: <reason>" when the clipboard write fails with an Error or a string', async () => {
    const withError = run(documentOf([recipeBlock()]), () => Promise.reject(new Error('denied')))
    const withString = run(documentOf([recipeBlock()]), () => Promise.reject('nope'))
    await settleTasks()
    expect(withError).toEqual(['Could not copy: denied'])
    expect(withString).toEqual(['Could not copy: nope'])
  })

  it('alerts when the clipboard API throws synchronously instead of returning a promise', async () => {
    const alerts = run(documentOf([recipeBlock()]), () => {
      throw new Error('no clipboard')
    })
    await settleTasks()
    expect(alerts).toEqual(['Could not copy: no clipboard'])
  })

  it('alerts "too large" for a single Recipe block over the block cap', async () => {
    const written: string[] = []
    const big = recipeBlock({ name: 'x'.repeat(SNIPPET_LIMITS.maxBlockChars) })
    const alerts = run(documentOf([big]), (text) => {
      written.push(text)
      return Promise.resolve()
    })
    await settleTasks()
    expect(alerts).toEqual([BOOKMARKLET_MESSAGES.tooLarge])
    expect(BOOKMARKLET_MESSAGES.tooLarge).toBe('This recipe is too large to copy.')
    expect(written).toEqual([])
  })

  it('alerts "too large" when the JSON-escaped payload passes the 2 MB cap although the raw blocks fit', async () => {
    const written: string[] = []
    const quoteHeavy = recipeBlock({ filler: Array.from({ length: 300_000 }, () => '') })
    expect(quoteHeavy.length * 2).toBeLessThan(SNIPPET_LIMITS.maxPayloadChars)
    expect(JSON.stringify([quoteHeavy, quoteHeavy]).length).toBeGreaterThan(SNIPPET_LIMITS.maxPayloadChars)
    const alerts = run(documentOf([quoteHeavy, quoteHeavy]), (text) => {
      written.push(text)
      return Promise.resolve()
    })
    await settleTasks()
    expect(alerts).toEqual([BOOKMARKLET_MESSAGES.tooLarge])
    expect(written).toEqual([])
  })

  it('alerts exactly once per run in every case', async () => {
    const alerts = run(documentOf([recipeBlock()]), () => Promise.resolve())
    await settleTasks()
    await settleTasks()
    expect(alerts).toHaveLength(1)
  })
})
