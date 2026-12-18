import { describe, expect, it } from 'vitest'
import { importUrlSchema, urlForLog } from './importUrl'

describe('importUrlSchema', () => {
  it('accepts http and https addresses and normalizes them', () => {
    expect(importUrlSchema.parse('https://example.com/a?b=1#c')).toBe('https://example.com/a?b=1#c')
    expect(importUrlSchema.parse('http://example.com')).toBe('http://example.com/')
    expect(importUrlSchema.parse('  HTTPS://Example.COM/Path  ')).toBe('https://example.com/Path')
  })

  it.each([
    ['empty', ''],
    ['blank', '   '],
    ['garbage', 'not a url'],
    ['no scheme', 'example.com/recipe'],
    ['ftp', 'ftp://example.com/file'],
    ['javascript', 'javascript:alert(1)'],
    ['file', 'file:///etc/passwd'],
    ['data', 'data:text/html,hello'],
    ['username and password', 'https://user:secret@example.com/'],
    ['username only', 'https://user@example.com/'],
    ['password only', 'https://:secret@example.com/'],
  ])('rejects %s', (_name, value) => {
    expect(() => importUrlSchema.parse(value)).toThrow()
  })

  it.each([undefined, null, 42, {}, ['https://example.com/']])('rejects the non-string %j', (value) => {
    expect(() => importUrlSchema.parse(value)).toThrow()
  })

  it('accepts an address of exactly 2048 characters and rejects 2049', () => {
    const prefix = 'https://example.com/'
    expect(() => importUrlSchema.parse(prefix + 'a'.repeat(2048 - prefix.length))).not.toThrow()
    expect(() => importUrlSchema.parse(prefix + 'a'.repeat(2049 - prefix.length))).toThrow()
  })
})

describe('urlForLog', () => {
  it('keeps origin and path only', () => {
    const url = importUrlSchema.parse('https://example.com:8443/recipes/soup?token=abc&x=1#step-2')
    expect(urlForLog(url)).toBe('https://example.com:8443/recipes/soup')
  })

  it('keeps the root path for a bare host', () => {
    expect(urlForLog(importUrlSchema.parse('http://example.com'))).toBe('http://example.com/')
  })
})
