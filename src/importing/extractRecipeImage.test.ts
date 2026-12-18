import { describe, expect, it } from 'vitest'
import { jsonLd, recipeBlock, recipeNode } from '../testSupport/importSupport'
import { extractRecipe } from './clipboard/extractRecipeDraft'

function imageOf(image: unknown, extra: Readonly<Record<string, unknown>> = {}): string | null {
  return extractRecipe([recipeBlock({ image, ...extra })])?.imageUrl ?? null
}

describe('schema.org image shapes', () => {
  it('reads a string', () => {
    expect(imageOf('https://img.example.com/a.jpg')).toBe('https://img.example.com/a.jpg')
  })

  it('reads an array of strings and takes the first', () => {
    expect(imageOf(['https://img.example.com/1.jpg', 'https://img.example.com/2.jpg'])).toBe('https://img.example.com/1.jpg')
  })

  it('reads an ImageObject with a url', () => {
    expect(imageOf({ '@type': 'ImageObject', url: 'https://img.example.com/o.jpg', width: 10 })).toBe('https://img.example.com/o.jpg')
  })

  it('reads an array of ImageObjects', () => {
    expect(imageOf([{ '@type': 'ImageObject', url: 'https://img.example.com/x.jpg' }, { url: 'https://img.example.com/y.jpg' }])).toBe(
      'https://img.example.com/x.jpg',
    )
  })

  it('reads a mix of strings and ImageObjects', () => {
    expect(imageOf([{ url: 'https://img.example.com/obj.jpg' }, 'https://img.example.com/str.jpg'])).toBe('https://img.example.com/obj.jpg')
  })

  it('skips unusable entries and takes the first usable one', () => {
    expect(imageOf(['/relative.jpg', 'ftp://img.example.com/a.jpg', 'data:image/png;base64,AAAA', 'javascript:alert(1)', '', 5, null, { url: 42 }, 'https://img.example.com/ok.jpg'])).toBe(
      'https://img.example.com/ok.jpg',
    )
  })

  it.each([
    ['a relative path', '/images/a.jpg'],
    ['a protocol-relative address', '//img.example.com/a.jpg'],
    ['an ftp address', 'ftp://img.example.com/a.jpg'],
    ['a data address', 'data:image/png;base64,AAAA'],
    ['an address with credentials', 'https://user:pass@img.example.com/a.jpg'],
    ['an empty string', ''],
    ['a number', 7],
    ['null', null],
    ['an empty array', []],
    ['an object without url', { '@type': 'ImageObject', contentUrl: 'https://img.example.com/a.jpg' }],
    ['an overlong address', `https://img.example.com/${'a'.repeat(3000)}.jpg`],
  ])('finds no picture in %s', (_name, image) => {
    expect(imageOf(image)).toBeNull()
  })

  it('finds no picture when the recipe has no image property', () => {
    expect(extractRecipe([jsonLd(recipeNode())])?.imageUrl).toBeNull()
  })

  it('trims whitespace around the address', () => {
    expect(imageOf('  https://img.example.com/a.jpg  ')).toBe('https://img.example.com/a.jpg')
  })

  it('does not loop on deeply nested arrays', () => {
    let nested: unknown = 'https://img.example.com/deep.jpg'
    for (let level = 0; level < 200; level += 1) nested = [nested]
    expect(() => imageOf(nested)).not.toThrow()
  })

  it('takes the picture of the recipe that was chosen, not of a later one', () => {
    const block = jsonLd([recipeNode({ name: 'First', image: 'https://img.example.com/first.jpg' }), recipeNode({ name: 'Second', image: 'https://img.example.com/second.jpg' })])
    expect(extractRecipe([block])?.imageUrl).toBe('https://img.example.com/first.jpg')
  })

  it('carries the picture of a partial recipe too', () => {
    const extracted = extractRecipe([recipeBlock({ recipeInstructions: undefined, image: 'https://img.example.com/p.jpg' })])
    expect(extracted?.outcome.kind).toBe('partial')
    expect(extracted?.imageUrl).toBe('https://img.example.com/p.jpg')
  })
})
