import { describe, expect, it } from 'vitest'
import { OCR_LIMITS } from './ocrLimits'
import { needsOrientationProbe, rotationToRetry } from './orientation'
import type { ProbeResult } from './orientation'

const score = (readableCharacters: number, confidence: number) => ({ readableCharacters, confidence })
const probe = (degrees: ProbeResult['degrees'], readableCharacters: number, confidence: number): ProbeResult => ({ degrees, readableCharacters, confidence })

describe('needsOrientationProbe', () => {
  it('probes a first pass with 99 readable characters and does not with 100 when confident', () => {
    expect(needsOrientationProbe(score(99, 95))).toBe(true)
    expect(needsOrientationProbe(score(100, 95))).toBe(false)
  })

  it('probes a first pass whose mean confidence is just under the threshold and not one at it', () => {
    expect(OCR_LIMITS.lowConfidenceBelow).toBe(60)
    expect(needsOrientationProbe(score(500, 59.9))).toBe(true)
    expect(needsOrientationProbe(score(500, 60))).toBe(false)
  })

  it('probes an empty first pass', () => {
    expect(needsOrientationProbe(score(0, 0))).toBe(true)
  })
})

describe('rotationToRetry', () => {
  const unrotated = score(80, 40)

  it('returns null when no probe beats the unrotated copy by 15 points', () => {
    expect(rotationToRetry(score(300, 50), unrotated, [probe(90, 300, 54.9), probe(270, 300, 30)])).toBeNull()
  })

  it('returns the turn that is exactly 15 points more confident than the unrotated copy', () => {
    expect(rotationToRetry(score(300, 50), unrotated, [probe(90, 10, 55), probe(270, 10, 20)])).toBe(90)
  })

  it('ignores more characters when the first pass already read 100 or more', () => {
    expect(rotationToRetry(score(100, 50), unrotated, [probe(90, 5000, 41), probe(270, 5000, 41)])).toBeNull()
  })

  it('accepts a probe that reads more characters than a first pass of under 100, even at lower confidence', () => {
    expect(rotationToRetry(score(40, 50), unrotated, [probe(90, 41, 10), probe(270, 5, 10)])).toBe(90)
  })

  it('does not accept a probe that reads the same number of characters as a first pass of under 100', () => {
    expect(rotationToRetry(score(40, 50), unrotated, [probe(90, 40, 41), probe(270, 39, 41)])).toBeNull()
  })

  it('picks the more confident turn when both qualify', () => {
    expect(rotationToRetry(score(300, 50), unrotated, [probe(90, 10, 60), probe(270, 10, 80)])).toBe(270)
    expect(rotationToRetry(score(300, 50), unrotated, [probe(90, 10, 80), probe(270, 10, 60)])).toBe(90)
  })

  it('returns null with no probes', () => {
    expect(rotationToRetry(score(0, 0), unrotated, [])).toBeNull()
  })

  it('gives the gain threshold as 15 points', () => {
    expect(OCR_LIMITS.rotationConfidenceGain).toBe(15)
  })
})
