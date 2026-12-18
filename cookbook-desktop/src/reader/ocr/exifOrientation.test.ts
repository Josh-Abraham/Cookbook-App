import { createCanvas, loadImage } from '@napi-rs/canvas'
import { describe, expect, it } from 'vitest'
import { withExifOrientation } from '../../testSupport/imageSupport'

function landscapeJpeg(): Uint8Array {
  const canvas = createCanvas(400, 200)
  const context = canvas.getContext('2d')
  context.fillStyle = '#fff'
  context.fillRect(0, 0, 400, 200)
  context.fillStyle = '#f00'
  context.fillRect(0, 0, 60, 60)
  return new Uint8Array(canvas.toBuffer('image/jpeg', 95))
}

describe('the image decoder applies EXIF orientation itself', () => {
  it.each([1, 2, 3, 4])('keeps a 400 x 200 photo at 400 x 200 for orientation %i', async (orientation) => {
    const image = await loadImage(withExifOrientation(landscapeJpeg(), orientation))
    expect([image.width, image.height]).toEqual([400, 200])
  })

  it.each([5, 6, 7, 8])('turns a 400 x 200 photo into 200 x 400 for orientation %i', async (orientation) => {
    const image = await loadImage(withExifOrientation(landscapeJpeg(), orientation))
    expect([image.width, image.height]).toEqual([200, 400])
  })

  it('puts the marked top-left corner at the top-right for orientation 6', async () => {
    const image = await loadImage(withExifOrientation(landscapeJpeg(), 6))
    const canvas = createCanvas(image.width, image.height)
    const context = canvas.getContext('2d')
    context.drawImage(image, 0, 0)
    const [red = 0, green = 255] = context.getImageData(190, 10, 1, 1).data
    expect(red).toBeGreaterThan(200)
    expect(green).toBeLessThan(80)
  })
})
