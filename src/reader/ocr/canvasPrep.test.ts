import { createCanvas } from '@napi-rs/canvas'
import { describe, expect, it } from 'vitest'
import { downscaledForProbe, rotatedBy, scaledForRecognition } from './canvasPrep'

const sizeOf = (canvas: { readonly width: number; readonly height: number }) => [canvas.width, canvas.height]

describe('scaledForRecognition', () => {
  it('scales an image whose long edge is over 4000 px down so the long edge is 4000', () => {
    expect(sizeOf(scaledForRecognition(createCanvas(8000, 2000)))).toEqual([4000, 1000])
    expect(sizeOf(scaledForRecognition(createCanvas(2000, 4001)))).toEqual([2000, 4000])
  })

  it('leaves a long edge of exactly 4000 px alone', () => {
    expect(sizeOf(scaledForRecognition(createCanvas(4000, 3000)))).toEqual([4000, 3000])
  })

  it('doubles an image whose long edge is under 1500 px', () => {
    expect(sizeOf(scaledForRecognition(createCanvas(600, 400)))).toEqual([1200, 800])
    expect(sizeOf(scaledForRecognition(createCanvas(1499, 100)))).toEqual([2998, 200])
  })

  it('leaves a long edge of exactly 1500 px alone', () => {
    expect(sizeOf(scaledForRecognition(createCanvas(1500, 1000)))).toEqual([1500, 1000])
  })

  it('keeps a one-pixel-wide image at least one pixel in each dimension', () => {
    expect(sizeOf(scaledForRecognition(createCanvas(1, 8000)))).toEqual([1, 4000])
    const tiny = scaledForRecognition(createCanvas(1, 1))
    expect(tiny.width).toBeGreaterThanOrEqual(1)
    expect(tiny.height).toBeGreaterThanOrEqual(1)
  })
})

describe('downscaledForProbe', () => {
  it('makes the long edge 1000 px', () => {
    expect(sizeOf(downscaledForProbe(createCanvas(4000, 2000)))).toEqual([1000, 500])
  })

  it('does not enlarge a smaller image', () => {
    expect(sizeOf(downscaledForProbe(createCanvas(600, 300)))).toEqual([600, 300])
  })
})

describe('rotatedBy', () => {
  it('swaps width and height for a quarter turn either way', () => {
    expect(sizeOf(rotatedBy(createCanvas(300, 100), 90))).toEqual([100, 300])
    expect(sizeOf(rotatedBy(createCanvas(300, 100), 270))).toEqual([100, 300])
  })

  it('turns the top-left corner to the top-right at 90 degrees and to the bottom-left at 270', () => {
    const source = createCanvas(40, 20)
    const context = source.getContext('2d')
    context.fillStyle = '#fff'
    context.fillRect(0, 0, 40, 20)
    context.fillStyle = '#f00'
    context.fillRect(0, 0, 10, 10)
    const redAt = (canvas: ReturnType<typeof rotatedBy>, x: number, y: number) => {
      const [red = 0, green = 0] = canvas.getContext('2d').getImageData(x, y, 1, 1).data
      return red > 200 && green < 60
    }
    const clockwise = rotatedBy(source, 90)
    expect(redAt(clockwise, 15, 5)).toBe(true)
    expect(redAt(clockwise, 5, 5)).toBe(false)
    const counter = rotatedBy(source, 270)
    expect(redAt(counter, 5, 35)).toBe(true)
    expect(redAt(counter, 5, 5)).toBe(false)
  })
})
