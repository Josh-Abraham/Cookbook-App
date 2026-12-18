import type { Canvas } from '@napi-rs/canvas'
import { needsOrientationProbe, rotationToRetry } from '../../import/ocr/orientation'
import type { PassScore, ProbeResult, ProbeRotation } from '../../import/ocr/orientation'
import { readableCharacterCount } from '../../import/text/outcomeFromReadText'
import { downscaledForProbe, rotatedBy } from './canvasPrep'
import type { Recognition, Recognizer } from './tesseractRecognizer'

export interface Recognized extends Recognition {
  readonly passes: number
}

const PROBE_ROTATIONS: ReadonlyArray<ProbeRotation> = [90, 270]

const recognizeCanvasAs = (recognizer: Recognizer, canvas: Canvas): Promise<Recognition> => recognizer.recognize(canvas.toBuffer('image/png'))

const scoreOf = (recognition: Recognition): PassScore => ({
  readableCharacters: readableCharacterCount(recognition.text),
  confidence: recognition.confidence,
})

/**
 * Recognises a page. Only when the first pass reads too little or too unsurely is the page tried sideways: the unrotated and both
 * quarter-turned small copies are read, and the full-size page again only at a turn that clearly did better. At most one full pass,
 * three probes and one full rerun.
 */
export async function recognizeCanvas(canvas: Canvas, recognizer: Recognizer): Promise<Recognized> {
  const first = await recognizeCanvasAs(recognizer, canvas)
  const firstScore = scoreOf(first)
  if (!needsOrientationProbe(firstScore)) return { ...first, passes: 1 }
  const small = downscaledForProbe(canvas)
  const unrotatedProbe = scoreOf(await recognizeCanvasAs(recognizer, small))
  const probes: ProbeResult[] = []
  for (const degrees of PROBE_ROTATIONS) {
    probes.push({ degrees, ...scoreOf(await recognizeCanvasAs(recognizer, rotatedBy(small, degrees))) })
  }
  const probePasses = 1 + 1 + PROBE_ROTATIONS.length
  const retry = rotationToRetry(firstScore, unrotatedProbe, probes)
  if (retry === null) return { ...first, passes: probePasses }
  const rerun = await recognizeCanvasAs(recognizer, rotatedBy(canvas, retry))
  const rerunScore = scoreOf(rerun)
  const better = rerunScore.readableCharacters > firstScore.readableCharacters || rerunScore.confidence > firstScore.confidence ? rerun : first
  return { ...better, passes: probePasses + 1 }
}
