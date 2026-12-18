import { describe, expect, it } from 'vitest'
import { pageOfItems, pageOfLines, readPositionedFixture, textItem } from '../../testSupport/pdfSupport'
import type { PdfTextItem } from './pdfPage'
import { pagesToText } from './readingOrder'

function linesOf(items: ReadonlyArray<PdfTextItem>): string[] {
  return pagesToText([pageOfItems(items)]).split('\n')
}

describe.each([
  'single-column-shuffled.json',
  'two-columns-shuffled.json',
  'ingredient-table-shuffled.json',
  'superscript-and-word-gaps.json',
])('positioned fixture %s (A16)', (name) => {
  it('reads the shuffled items into the expected lines', () => {
    const fixture = readPositionedFixture(name)
    expect(pagesToText(fixture.pages).split('\n')).toEqual(fixture.expectedLines)
  })

  it('gives the same lines whatever order the items arrive in', () => {
    const fixture = readPositionedFixture(name)
    const reversed = fixture.pages.map((page) => ({ ...page, items: [...page.items].reverse() }))
    expect(pagesToText(reversed)).toBe(pagesToText(fixture.pages))
  })
})

describe('line grouping (A14)', () => {
  it('merges a superscript raised by less than half the font height into the line', () => {
    expect(linesOf([textItem('1', 72, 100), textItem('½', 80, 96, { fontSize: 8, width: 6 }), textItem('cups flour', 92, 100)])).toEqual(['1 ½ cups flour'])
  })

  it('keeps items one font height apart on separate lines', () => {
    expect(linesOf([textItem('first', 72, 100), textItem('second', 72, 112)])).toEqual(['first', 'second'])
  })

  it('inserts no space when the x gap is at most 0.2 of the font size and a space when it is larger', () => {
    expect(linesOf([textItem('ab', 72, 100, { width: 12 }), textItem('cd', 84.2, 100, { width: 12 })])).toEqual(['abcd'])
    expect(linesOf([textItem('ab', 72, 100, { width: 12 }), textItem('cd', 86.5, 100, { width: 12 })])).toEqual(['ab cd'])
  })

  it('does not double a space when an item already carries one', () => {
    expect(linesOf([textItem('ab ', 72, 100, { width: 12 }), textItem('cd', 90, 100, { width: 12 })])).toEqual(['ab cd'])
  })
})

describe('columns (criterion 2, A15)', () => {
  function twoColumnPage(leftRows: number, rightRows: number): PdfTextItem[] {
    const left = Array.from({ length: leftRows }, (_, index) => textItem(`left row ${index + 1} has words`, 72, 200 + index * 20))
    const right = Array.from({ length: rightRows }, (_, index) => textItem(`right row ${index + 1} has words`, 340, 200 + index * 20 + (index % 2) * 3))
    return [textItem('Title spanning the whole page width, long enough to cross the gutter', 72, 100), ...left, ...right]
  }

  it('reads the left column before the right and the spanning title first', () => {
    const lines = linesOf(twoColumnPage(5, 5))
    expect(lines[0]).toMatch(/^Title spanning/)
    expect(lines.slice(1)).toEqual([
      ...[1, 2, 3, 4, 5].map((n) => `left row ${n} has words`),
      ...[1, 2, 3, 4, 5].map((n) => `right row ${n} has words`),
    ])
  })

  it('does not split into columns when a side has fewer than 3 lines', () => {
    const lines = linesOf(twoColumnPage(5, 2))
    expect(lines).toContain('left row 1 has words right row 1 has words')
  })

  it('reads a footer spanning the gutter after the column block', () => {
    const lines = linesOf([...twoColumnPage(4, 4), textItem('Footer line spanning across the gutter of the whole page here', 72, 600)])
    expect(lines.at(-1)).toMatch(/^Footer line/)
    expect(lines.indexOf('right row 4 has words')).toBeLessThan(lines.length - 1)
  })

  it('keeps single-column text with only one block as is', () => {
    expect(pagesToText([pageOfLines(['one', 'two', 'three'])])).toBe('one\ntwo\nthree')
  })
})

describe('tables (A15)', () => {
  it('keeps a quantity cell and its name cell on the same line, in that order', () => {
    const rows = [
      ['1 1/2', 'tablespoons olive oil'],
      ['2', 'cloves garlic, minced'],
      ['1', 'large onion, diced'],
      ['3/4', 'cup vegetable broth'],
    ]
    const items = rows.flatMap(([quantity = '', name = ''], index) => [
      textItem(quantity, 72, 200 + index * 20, { width: 30 }),
      textItem(name, 250, 200 + index * 20, { width: 140 }),
    ])
    expect(linesOf(items)).toEqual(rows.map(([quantity, name]) => `${quantity} ${name}`))
  })

  it('keeps the table line order when the name cells arrive first', () => {
    const rows = [
      ['1 1/2', 'tablespoons olive oil'],
      ['2', 'cloves garlic, minced'],
      ['1', 'large onion, diced'],
    ]
    const names = rows.map(([, name = ''], index) => textItem(name, 250, 200 + index * 20, { width: 140 }))
    const quantities = rows.map(([quantity = ''], index) => textItem(quantity, 72, 200 + index * 20, { width: 30 }))
    expect(linesOf([...names, ...quantities])).toEqual(rows.map(([quantity, name]) => `${quantity} ${name}`))
  })
})

describe('pages and edges', () => {
  it('separates pages with a form feed', () => {
    expect(pagesToText([pageOfLines(['a']), pageOfLines(['b'], 2)])).toBe('a\fb')
  })

  it('returns an empty string for no pages and for a page without items', () => {
    expect(pagesToText([])).toBe('')
    expect(pagesToText([pageOfItems([])])).toBe('')
  })

  it('survives zero-width and zero-font-size items without throwing', () => {
    expect(() => linesOf([textItem('x', 10, 10, { width: 0, fontSize: 0 }), textItem('y', 10, 10, { width: 0, fontSize: 0 })])).not.toThrow()
  })

  it('survives a page of the item cap size quickly', () => {
    const items = Array.from({ length: 20_000 }, (_, index) => textItem('w', 72 + (index % 50) * 8, 20 + Math.floor(index / 50) * 2))
    const started = Date.now()
    expect(() => pagesToText([pageOfItems(items)])).not.toThrow()
    expect(Date.now() - started).toBeLessThan(10_000)
  })
})
