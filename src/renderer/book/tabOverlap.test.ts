import { describe, expect, it } from 'vitest'
import { placeTabs } from './tabOverlap'

const TAB_HEIGHT = 88
const COLUMN_HEIGHT = 708

function columnHeight(tabCount: number): number {
  const placements = placeTabs(tabCount, 0)
  return placements.reduce((total, placement) => total + TAB_HEIGHT + placement.marginTop, 0)
}

describe('placeTabs', () => {
  it('places a single tab without overlap', () => {
    expect(placeTabs(1, 0)).toEqual([{ marginTop: 0, zIndex: 50 }])
  })

  it('keeps tabs at full size with a gap when they exactly fit', () => {
    const placements = placeTabs(7, 0)
    expect(columnHeight(7)).toBeLessThanOrEqual(COLUMN_HEIGHT)
    expect(placements.slice(1).every((placement) => placement.marginTop === 4)).toBe(true)
  })

  it('tucks tabs under each other evenly once they no longer fit', () => {
    const placements = placeTabs(9, 0)
    const margins = placements.slice(1).map((placement) => placement.marginTop)
    expect(margins.every((margin) => margin < 0)).toBe(true)
    expect(new Set(margins).size).toBe(1)
    expect(columnHeight(9)).toBeCloseTo(COLUMN_HEIGHT)
  })

  it('brings the current tab to the front and stacks the rest in order', () => {
    const placements = placeTabs(9, 3)
    const zIndexes = placements.map((placement) => placement.zIndex)
    expect(Math.max(...zIndexes)).toBe(zIndexes[3])
    const others = zIndexes.filter((_, index) => index !== 3)
    expect(others).toEqual([...others].sort((a, b) => a - b))
  })
})
