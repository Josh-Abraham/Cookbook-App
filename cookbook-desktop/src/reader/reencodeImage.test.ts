import { createCanvas, loadImage } from '@napi-rs/canvas'
import { describe, expect, it } from 'vitest'
import { readImageFixture, tinyBmpBytes, withExifOrientation } from '../testSupport/imageSupport'
import { reencodeImage } from './reencodeImage'

function pngOf(width: number, height: number, paint?: (context: ReturnType<ReturnType<typeof createCanvas>['getContext']>) => void): Uint8Array {
  const canvas = createCanvas(width, height)
  paint?.(canvas.getContext('2d'))
  return new Uint8Array(canvas.toBuffer('image/png'))
}

function landscapeJpeg(): Uint8Array {
  const canvas = createCanvas(400, 200)
  const context = canvas.getContext('2d')
  context.fillStyle = '#fff'
  context.fillRect(0, 0, 400, 200)
  context.fillStyle = '#f00'
  context.fillRect(0, 0, 60, 60)
  return new Uint8Array(canvas.toBuffer('image/jpeg', 95))
}

async function reencoded(bytes: Uint8Array): Promise<Uint8Array> {
  const reply = await reencodeImage(bytes)
  if (!reply.ok) throw new Error(`expected success, got ${reply.failure} ${reply.errorName}`)
  return reply.bytes
}

async function sizeOf(bytes: Uint8Array): Promise<[number, number]> {
  const image = await loadImage(bytes)
  return [image.width, image.height]
}

function containsAscii(bytes: Uint8Array, text: string): boolean {
  return Buffer.from(bytes).includes(text)
}

describe('reencodeImage', () => {
  it('returns a JPEG for a JPEG, a PNG, a WebP and a BMP', async () => {
    const webp = new Uint8Array(createCanvas(20, 20).toBuffer('image/webp'))
    for (const input of [readImageFixture('photo-like.jpg'), readImageFixture('clean.png'), webp, tinyBmpBytes()]) {
      const output = await reencoded(input)
      expect([...output.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff])
      expect((await sizeOf(output)).every((edge) => edge > 0)).toBe(true)
    }
  })

  it('applies EXIF orientation and leaves no EXIF behind', async () => {
    const tagged = withExifOrientation(landscapeJpeg(), 6)
    expect(containsAscii(tagged, 'Exif')).toBe(true)
    const output = await reencoded(tagged)
    expect(await sizeOf(output)).toEqual([200, 400])
    expect(containsAscii(output, 'Exif')).toBe(false)
    expect(containsAscii(output, 'http://ns.adobe.com/xap')).toBe(false)
  })

  it('leaves no APP1 or APP13 metadata segment in the output', async () => {
    const output = await reencoded(withExifOrientation(landscapeJpeg(), 3))
    const markers: number[] = []
    for (let index = 2; index + 3 < output.length && markers.length < 6; ) {
      if (output[index] !== 0xff) break
      const marker = output[index + 1] ?? 0
      if (marker === 0xda) break
      markers.push(marker)
      index += 2 + ((output[index + 2] ?? 0) << 8) + (output[index + 3] ?? 0)
    }
    expect(markers).not.toContain(0xe1)
    expect(markers).not.toContain(0xed)
  })

  it.each([
    ['wide', 4000, 1000, [2000, 500]],
    ['tall', 1000, 4000, [500, 2000]],
    ['square over', 3000, 3000, [2000, 2000]],
    ['exactly at the cap', 2000, 1000, [2000, 1000]],
    ['one over the cap', 2001, 1000, [2000, 1000]],
    ['small, never upscaled', 100, 50, [100, 50]],
  ])('%s: %i x %i becomes %j', async (_name, width, height, expected) => {
    expect(await sizeOf(await reencoded(pngOf(width, height)))).toEqual(expected)
  })

  it('turns PNG transparency into white', async () => {
    const output = await reencoded(pngOf(40, 40))
    const image = await loadImage(output)
    const canvas = createCanvas(image.width, image.height)
    const context = canvas.getContext('2d')
    context.drawImage(image, 0, 0)
    const [red = 0, green = 0, blue = 0] = context.getImageData(20, 20, 1, 1).data
    expect([red, green, blue].every((channel) => channel >= 250)).toBe(true)
  })

  it('keeps opaque colour', async () => {
    const output = await reencoded(
      pngOf(40, 40, (context) => {
        context.fillStyle = '#ff0000'
        context.fillRect(0, 0, 40, 40)
      }),
    )
    const image = await loadImage(output)
    const canvas = createCanvas(image.width, image.height)
    const context = canvas.getContext('2d')
    context.drawImage(image, 0, 0)
    const [red = 0, green = 255] = context.getImageData(20, 20, 1, 1).data
    expect(red).toBeGreaterThan(220)
    expect(green).toBeLessThan(40)
  })

  it.each([
    ['garbage', new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])],
    ['empty', new Uint8Array(0)],
    ['text', new TextEncoder().encode('<html>not an image</html>')],
    ['a JPEG signature with nothing after it', new Uint8Array([0xff, 0xd8, 0xff])],
    ['a PNG signature with nothing after it', new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
  ])('fails cleanly for %s', async (_name, bytes) => {
    expect(await reencodeImage(bytes)).toEqual({ ok: false, failure: 'undecodable', errorName: expect.any(String) })
  })

  it('never throws for a truncated image', async () => {
    const photo = readImageFixture('photo-like.jpg')
    const reply = await reencodeImage(photo.subarray(0, Math.floor(photo.length / 2)))
    expect(typeof reply.ok).toBe('boolean')
  })
})
