import { describe, expect, it } from 'vitest'
import { displayTotalTime } from './duration'

const time = (total: unknown, prep: unknown = undefined, cook: unknown = undefined) => displayTotalTime({ total, prep, cook })

describe('displayTotalTime', () => {
  it.each([
    ['PT1H30M', '1 hr 30 min'],
    ['PT45M', '45 min'],
    ['PT1H', '1 hr'],
    ['PT90M', '1 hr 30 min'],
    ['P1DT2H', '1 day 2 hr'],
    ['P2D', '2 days'],
  ])('formats %s as %s', (iso, expected) => {
    expect(time(iso)).toBe(expected)
  })

  it('sums prep and cook when total is missing', () => {
    expect(time(undefined, 'PT10M', 'PT20M')).toBe('30 min')
    expect(time(undefined, 'PT45M', 'PT30M')).toBe('1 hr 15 min')
  })

  it('uses whichever of prep or cook is present', () => {
    expect(time(undefined, 'PT10M')).toBe('10 min')
    expect(time(undefined, undefined, 'PT20M')).toBe('20 min')
  })

  it('treats PT0M and other zero totals as missing and falls back to prep + cook', () => {
    expect(time('PT0M', 'PT5M', 'PT10M')).toBe('15 min')
    expect(time('PT0S', 'PT5M', 'PT10M')).toBe('15 min')
    expect(time('P0D', 'PT5M')).toBe('5 min')
  })

  it('ignores prep and cook when a real total exists', () => {
    expect(time('PT1H', 'PT10M', 'PT20M')).toBe('1 hr')
  })

  it('returns an empty string when nothing usable is given', () => {
    expect(time('PT0M')).toBe('')
    expect(time(undefined)).toBe('')
    expect(time('PT0M', 'PT0M', 'PT0M')).toBe('')
  })

  it.each(['soon', 'PT', 'P', '45', '1h30m', 'PTXM', '', '   ', 'PT-5M'])('returns "" for the garbage %j', (garbage) => {
    expect(time(garbage)).toBe('')
  })

  it.each([45, null, {}, [], ['PT1H'], true, Number.NaN])('never throws on the non-string %j', (value) => {
    expect(time(value, value, value)).toBe('')
  })

  it('falls back to prep + cook when the total is garbage', () => {
    expect(time('soon', 'PT10M', 'PT5M')).toBe('15 min')
  })
})
