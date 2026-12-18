import { describe, expect, it } from 'vitest'
import { fitScale, STAGE_HEIGHT, STAGE_WIDTH } from './fitScale'

describe('fitScale', () => {
  it('is 1 when the window is exactly the desk size', () => {
    expect(fitScale(STAGE_WIDTH, STAGE_HEIGHT)).toBe(1)
  })

  it('shrinks to the smaller of width and height', () => {
    expect(fitScale(640, 5000)).toBe(0.5)
    expect(fitScale(5000, 435)).toBe(0.5)
  })

  it('never grows past 1.5', () => {
    expect(fitScale(10000, 10000)).toBe(1.5)
  })
})
