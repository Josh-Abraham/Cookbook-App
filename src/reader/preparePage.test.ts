import { createCanvas, loadImage } from '@napi-rs/canvas'
import { describe, expect, it } from 'vitest'
import { readImageFixture } from '../testSupport/imageSupport'
import { encryptedPdfBytes, readPdfFixture } from '../testSupport/pdfSupport'
import { scaledForRecognition } from './ocr/canvasPrep'
import { prepareImage, preparePdfPage } from './preparePage'
import { renderPdfPage } from './pdf/renderPdfPage'

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

async function expectedPng(bytes: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await scaledForRecognition(await loadImage(bytes)).encode('png'))
}

function bytesOf(reply: Awaited<ReturnType<typeof prepareImage>> | Awaited<ReturnType<typeof preparePdfPage>>): Uint8Array {
  if (!reply.ok) throw new Error(`expected bytes, got ${reply.failure}`)
  return reply.bytes
}

describe('prepareImage', () => {
  it.each(['clean.png', 'tiny.png', 'photo-like.jpg', 'sideways.png', 'exif-rotated.jpg'])(
    'returns the canvas recognition starts from for %s, byte for byte, as a PNG',
    async (name) => {
      const source = readImageFixture(name)
      const bytes = bytesOf(await prepareImage(source))
      expect([...bytes.subarray(0, 8)]).toEqual(PNG_SIGNATURE)
      expect(Buffer.from(bytes).equals(Buffer.from(await expectedPng(source)))).toBe(true)
    },
  )

  it('keeps a sideways photo sideways: tesseract is the one that finds the rotation, the model gets the upright-as-decoded canvas', async () => {
    const source = readImageFixture('sideways.png')
    const decoded = await loadImage(source)
    const prepared = await loadImage(Buffer.from(bytesOf(await prepareImage(source))))
    expect(decoded.height).toBeGreaterThan(decoded.width)
    expect(prepared.height).toBeGreaterThan(prepared.width)
    expect(prepared.width).toBe(decoded.width * 2)
  })

  it('applies EXIF orientation: the photo stored sideways comes out with the dimensions of the upright page', async () => {
    const upright = await loadImage(Buffer.from(bytesOf(await prepareImage(readImageFixture('clean.png')))))
    const prepared = await loadImage(Buffer.from(bytesOf(await prepareImage(readImageFixture('exif-rotated.jpg')))))
    expect(prepared.width).toBe(upright.width)
    expect(prepared.height).toBe(upright.height)
  })

  it('scales a long edge over 4000 px down to 4000 and a short one under 1500 px up 2x', async () => {
    const wide = createCanvas(5000, 100)
    const tall = await loadImage(Buffer.from(bytesOf(await prepareImage(new Uint8Array(wide.toBuffer('image/png'))))))
    expect(tall.width).toBe(4000)
    const small = readImageFixture('tiny.png')
    const upscaled = await loadImage(Buffer.from(bytesOf(await prepareImage(small))))
    expect(upscaled.width).toBe((await loadImage(small)).width * 2)
  })

  it('says undecodable for bytes that are not an image', async () => {
    expect(await prepareImage(new TextEncoder().encode('not an image'))).toMatchObject({ ok: false, failure: 'undecodable' })
  })
})

describe('preparePdfPage', () => {
  it('returns the rendered page recognition starts from, byte for byte, as a PNG', async () => {
    const pdf = readPdfFixture('scanned-two-page.pdf')
    const render = await renderPdfPage(pdf, 2)
    if (!render.ok) throw new Error(`render failed: ${render.failure}`)
    const bytes = bytesOf(await preparePdfPage(pdf, 2))
    expect([...bytes.subarray(0, 8)]).toEqual(PNG_SIGNATURE)
    expect(Buffer.from(bytes).equals(Buffer.from(await render.canvas.encode('png')))).toBe(true)
  }, 30_000)

  it('fails for a page that does not exist', async () => {
    expect((await preparePdfPage(readPdfFixture('scanned-two-page.pdf'), 99)).ok).toBe(false)
  })

  it('says password for a protected PDF', async () => {
    expect(await preparePdfPage(encryptedPdfBytes('secret'), 1)).toMatchObject({ ok: false, failure: 'password' })
  })

  it('says damaged for a corrupt PDF', async () => {
    expect(await preparePdfPage(readPdfFixture('corrupt.pdf'), 1)).toMatchObject({ ok: false, failure: 'damaged' })
  })
})
