import { OCR_LIMITS } from './ocrLimits'

export type ProbeRotation = 90 | 270

export interface PassScore {
  readonly readableCharacters: number
  readonly confidence: number
}

export interface ProbeResult extends PassScore {
  readonly degrees: ProbeRotation
}

/** Whether a first pass read too little, or too unsurely, to trust without trying the page sideways. */
export function needsOrientationProbe(first: PassScore): boolean {
  return first.readableCharacters < OCR_LIMITS.fewReadableChars || first.confidence < OCR_LIMITS.lowConfidenceBelow
}

/**
 * The rotation worth a full-size rerun, or null. A probe qualifies when it is at least 15 points more confident than the unrotated
 * small copy (like for like), or, when the first pass read under 100 characters, when it read more characters than that pass.
 */
export function rotationToRetry(first: PassScore, unrotatedProbe: PassScore, probes: ReadonlyArray<ProbeResult>): ProbeRotation | null {
  const readLittle = first.readableCharacters < OCR_LIMITS.fewReadableChars
  const qualifying = probes.filter(
    (probe) =>
      probe.confidence >= unrotatedProbe.confidence + OCR_LIMITS.rotationConfidenceGain ||
      (readLittle && probe.readableCharacters > first.readableCharacters),
  )
  const best = qualifying.reduce<ProbeResult | null>(
    (leading, probe) => (leading === null || probe.confidence > leading.confidence ? probe : leading),
    null,
  )
  return best === null ? null : best.degrees
}
