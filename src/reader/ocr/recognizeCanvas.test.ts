import { createCanvas } from '@napi-rs/canvas'
import { describe, expect, it } from 'vitest'
import { readImageHeader } from '../../import/files/imageHeader'
import { recognizeCanvas } from './recognizeCanvas'
import type { Recognition, Recognizer } from './tesseractRecognizer'

type PassKind = 'full' | 'small' | 'small-rotated' | 'full-rotated'

interface Pass {
  readonly kind: PassKind
  readonly width: number
  readonly height: number
}

const WIDE = { width: 2000, height: 1000 }

function text(characters: number): string {
  return 'a'.repeat(characters)
}

/** A recognizer that classifies each call by the size of the PNG it is given and answers from a script. */
function scripted(answer: (pass: Pass) => Recognition): Recognizer & { readonly passes: Pass[] } {
  const passes: Pass[] = []
  return {
    passes,
    recognize(image) {
      const header = readImageHeader(new Uint8Array(image))
      if (header.kind !== 'image') throw new Error('the recognizer was not given an image')
      const wide = header.width > header.height
      const full = Math.max(header.width, header.height) === Math.max(WIDE.width, WIDE.height)
      const kind: PassKind = full ? (wide ? 'full' : 'full-rotated') : wide ? 'small' : 'small-rotated'
      const pass = { kind, width: header.width, height: header.height }
      passes.push(pass)
      return Promise.resolve(answer(pass))
    },
  }
}

const canvas = () => createCanvas(WIDE.width, WIDE.height)

describe('recognizeCanvas orientation policy', () => {
  it('reads a confident first pass once and does nothing else', async () => {
    const recognizer = scripted(() => ({ text: text(500), confidence: 90 }))
    const result = await recognizeCanvas(canvas(), recognizer)
    expect(result.passes).toBe(1)
    expect(recognizer.passes.map((pass) => pass.kind)).toEqual(['full'])
  })

  it('probes at 0, 90 and 270 degrees on a copy of about 1000 px when the first pass read 99 characters', async () => {
    const recognizer = scripted(() => ({ text: text(99), confidence: 90 }))
    const result = await recognizeCanvas(canvas(), recognizer)
    expect(recognizer.passes).toEqual([
      { kind: 'full', width: 2000, height: 1000 },
      { kind: 'small', width: 1000, height: 500 },
      { kind: 'small-rotated', width: 500, height: 1000 },
      { kind: 'small-rotated', width: 500, height: 1000 },
    ])
    expect(result.passes).toBe(4)
  })

  it('does not probe a first pass of exactly 100 readable characters at 60 confidence', async () => {
    const recognizer = scripted(() => ({ text: text(100), confidence: 60 }))
    expect((await recognizeCanvas(canvas(), recognizer)).passes).toBe(1)
  })

  it('probes a first pass with plenty of text but mean confidence under 60', async () => {
    const recognizer = scripted(() => ({ text: text(500), confidence: 59 }))
    const result = await recognizeCanvas(canvas(), recognizer)
    expect(result.passes).toBe(4)
  })

  it('does not count spaces and line breaks as readable characters', async () => {
    const recognizer = scripted(() => ({ text: `${text(50)}\n   \n${' '.repeat(100)}${text(49)}`, confidence: 95 }))
    expect((await recognizeCanvas(canvas(), recognizer)).passes).toBe(4)
  })

  it('reruns the full image rotated when a probe is 15 points more confident than the unrotated probe, and keeps the better rerun', async () => {
    const recognizer = scripted((pass) => {
      if (pass.kind === 'full') return { text: text(30), confidence: 20 }
      if (pass.kind === 'small') return { text: text(30), confidence: 20 }
      if (pass.kind === 'small-rotated') return { text: text(300), confidence: 35 }
      return { text: text(900), confidence: 88 }
    })
    const result = await recognizeCanvas(canvas(), recognizer)
    expect(result.passes).toBe(5)
    expect(result.text).toBe(text(900))
    expect(result.confidence).toBe(88)
    expect(recognizer.passes.at(-1)).toEqual({ kind: 'full-rotated', width: 1000, height: 2000 })
  })

  it('keeps the first pass when the rerun reads fewer characters and is less confident', async () => {
    const recognizer = scripted((pass) => {
      if (pass.kind === 'full') return { text: text(90), confidence: 50 }
      if (pass.kind === 'small') return { text: text(10), confidence: 20 }
      if (pass.kind === 'small-rotated') return { text: text(300), confidence: 90 }
      return { text: text(20), confidence: 30 }
    })
    const result = await recognizeCanvas(canvas(), recognizer)
    expect(result.passes).toBe(5)
    expect(result.text).toBe(text(90))
    expect(result.confidence).toBe(50)
  })

  it('takes the rerun when it is more confident even though it reads fewer characters', async () => {
    const recognizer = scripted((pass) => {
      if (pass.kind === 'full') return { text: text(90), confidence: 40 }
      if (pass.kind === 'small') return { text: text(10), confidence: 20 }
      if (pass.kind === 'small-rotated') return { text: text(300), confidence: 90 }
      return { text: text(80), confidence: 70 }
    })
    expect((await recognizeCanvas(canvas(), recognizer)).confidence).toBe(70)
  })

  it('takes the rerun when it reads more characters even though it is less confident', async () => {
    const recognizer = scripted((pass) => {
      if (pass.kind === 'full') return { text: text(90), confidence: 55 }
      if (pass.kind === 'small') return { text: text(10), confidence: 20 }
      if (pass.kind === 'small-rotated') return { text: text(300), confidence: 90 }
      return { text: text(95), confidence: 52 }
    })
    expect((await recognizeCanvas(canvas(), recognizer)).text).toBe(text(95))
  })

  it('does no rerun when no probe beats the unrotated probe by 15 points and the first pass read 100 or more characters', async () => {
    const recognizer = scripted((pass) => {
      if (pass.kind === 'full') return { text: text(400), confidence: 50 }
      if (pass.kind === 'small') return { text: text(400), confidence: 50 }
      return { text: text(900), confidence: 64 }
    })
    const result = await recognizeCanvas(canvas(), recognizer)
    expect(result.passes).toBe(4)
    expect(result.text).toBe(text(400))
  })

  it('reruns for a probe that reads more characters when the first pass read under 100, even at no confidence gain', async () => {
    const recognizer = scripted((pass) => {
      if (pass.kind === 'full') return { text: text(10), confidence: 30 }
      if (pass.kind === 'small') return { text: text(10), confidence: 30 }
      if (pass.kind === 'small-rotated') return { text: text(60), confidence: 30 }
      return { text: text(200), confidence: 80 }
    })
    const result = await recognizeCanvas(canvas(), recognizer)
    expect(result.passes).toBe(5)
    expect(result.text).toBe(text(200))
  })

  it('never makes more than 5 passes', async () => {
    const recognizer = scripted((pass) => ({ text: text(pass.kind === 'full' ? 1 : 500), confidence: pass.kind === 'small' ? 1 : 99 }))
    const result = await recognizeCanvas(canvas(), recognizer)
    expect(result.passes).toBeLessThanOrEqual(5)
    expect(recognizer.passes.length).toBeLessThanOrEqual(5)
  })

  it('lets a recognizer failure part-way through the probes reach the caller', async () => {
    const recognizer = scripted((pass) => {
      if (pass.kind === 'small-rotated') throw new TypeError('worker died')
      return { text: '', confidence: 0 }
    })
    await expect(recognizeCanvas(canvas(), recognizer)).rejects.toBeInstanceOf(TypeError)
  })

  it('does not scale up a probe copy of an image already under 1000 px', async () => {
    const recognizer = scripted(() => ({ text: '', confidence: 0 }))
    await recognizeCanvas(createCanvas(800, 400), recognizer)
    expect(recognizer.passes.map((pass) => [pass.width, pass.height])).toEqual([
      [800, 400],
      [800, 400],
      [400, 800],
      [400, 800],
    ])
  })
})
