import { describe, expect, it } from 'vitest'
import { plainText, textRows } from './text'

describe('plainText', () => {
  it('strips tags and decodes entities', () => {
    expect(plainText('<b>1 cup</b> flour &amp; sugar')).toBe('1 cup flour & sugar')
    expect(plainText('Mom&#8217;s &#x27;best&#x27; &quot;soup&quot;')).toBe('Mom’s \'best\' "soup"')
  })

  it('strips tags before decoding so an encoded less-than survives', () => {
    expect(plainText('&lt;100 g flour')).toBe('<100 g flour')
    expect(plainText('&lt;b&gt;bold&lt;/b&gt;')).toBe('<b>bold</b>')
  })

  it('decodes only once', () => {
    expect(plainText('&amp;lt;')).toBe('&lt;')
  })

  it('leaves unknown entities as they are', () => {
    expect(plainText('a &notanentity; b')).toBe('a &notanentity; b')
  })

  it('collapses runs of whitespace, including non-breaking spaces and newlines', () => {
    expect(plainText('  a \t  b\n\n c&nbsp;&nbsp;d  ')).toBe('a b c d')
  })

  it('returns an empty string for empty or tag-only input', () => {
    expect(plainText('')).toBe('')
    expect(plainText('<p> </p>')).toBe('')
  })
})

describe('textRows', () => {
  it('splits on newlines, collapses whitespace per row and drops empty rows', () => {
    expect(textRows('Mix.\r\nFry   it.\n\n  \n<b>Serve</b>')).toEqual(['Mix.', 'Fry it.', 'Serve'])
  })

  it('splits after decoding, so an encoded newline splits too', () => {
    expect(textRows('One&#10;Two')).toEqual(['One', 'Two'])
  })

  it('returns no rows for blank input', () => {
    expect(textRows(' \n \n')).toEqual([])
    expect(textRows('')).toEqual([])
  })
})
