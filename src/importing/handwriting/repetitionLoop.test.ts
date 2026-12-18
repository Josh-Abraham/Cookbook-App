import { describe, expect, it } from 'vitest'
import { collapseRepeatedLines, isRepetitionLoop } from './repetitionLoop'

const lines = (count: number, make: (index: number) => string): string => Array.from({ length: count }, (_, index) => make(index)).join('\n')

describe('isRepetitionLoop', () => {
  it('is false with 9 identical lines and true with 10', () => {
    expect(isRepetitionLoop(lines(9, () => 'same'))).toBe(false)
    expect(isRepetitionLoop(lines(10, () => 'same'))).toBe(true)
  })

  it('is true when the last 10 lines alternate between two lines', () => {
    expect(isRepetitionLoop(lines(10, (index) => (index % 2 === 0 ? 'a' : 'b')))).toBe(true)
  })

  it('is false when the last 10 lines hold three distinct lines', () => {
    expect(isRepetitionLoop(lines(10, (index) => ['a', 'b', 'c'][index % 3] ?? ''))).toBe(false)
  })

  it('looks only at the last 10: good text then a loop is a loop', () => {
    const text = `${lines(20, (index) => `real line ${index}`)}\n${lines(10, () => 'stuck')}`
    expect(isRepetitionLoop(text)).toBe(true)
  })

  it('looks only at the last 10: a loop that then recovers is not a loop', () => {
    const text = `${lines(30, () => 'stuck')}\n${lines(10, (index) => `real line ${index}`)}`
    expect(isRepetitionLoop(text)).toBe(false)
  })

  it('does not count blank lines toward the 10', () => {
    expect(isRepetitionLoop(`${lines(9, () => 'same')}\n\n\n\n`)).toBe(false)
    expect(isRepetitionLoop(lines(10, () => 'same').split('\n').join('\n\n'))).toBe(true)
  })

  it('compares trimmed lines and accepts CRLF', () => {
    expect(isRepetitionLoop(lines(10, (index) => (index % 2 === 0 ? ' same ' : 'same')).replace(/\n/g, '\r\n'))).toBe(true)
  })

  it('is false for empty text', () => {
    expect(isRepetitionLoop('')).toBe(false)
  })
})

describe('collapseRepeatedLines', () => {
  it('collapses consecutive identical lines to one', () => {
    expect(collapseRepeatedLines('a\na\na\nb\nb')).toBe('a\nb')
  })

  it('keeps identical lines that are not consecutive', () => {
    expect(collapseRepeatedLines('a\nb\na')).toBe('a\nb\na')
  })

  it('compares lines ignoring surrounding whitespace', () => {
    expect(collapseRepeatedLines('a\n a \na')).toBe('a')
  })

  it('keeps blank lines', () => {
    expect(collapseRepeatedLines('a\n\nb\n\n\nc')).toBe('a\n\nb\n\n\nc')
  })
})
