import { OPS } from 'pdfjs-dist/legacy/build/pdf.mjs'

type Matrix = readonly [number, number, number, number, number, number]

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0]

const IMAGE_PAINT_OPS: ReadonlySet<number> = new Set([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject])

/** The operator list as pdf.js reports it: parallel arrays of operator codes and their arguments. */
export interface OperatorListLike {
  readonly fnArray: ArrayLike<number>
  readonly argsArray: ArrayLike<unknown>
}

function matrixOf(args: unknown): Matrix | null {
  if (!Array.isArray(args) || args.length < 6) return null
  const [a, b, c, d, e, f] = args
  return [a, b, c, d, e, f].every((value) => typeof value === 'number') ? [a, b, c, d, e, f] : null
}

function concatenated(matrix: Matrix, outer: Matrix): Matrix {
  const [a, b, c, d, e, f] = matrix
  const [oa, ob, oc, od, oe, outerF] = outer
  return [a * oa + b * oc, a * ob + b * od, c * oa + d * oc, c * ob + d * od, e * oa + f * oc + oe, e * ob + f * od + outerF]
}

/** An image is painted into the unit square, so the area it covers is the CTM's determinant. */
function paintedArea([a, b, c, d]: Matrix): number {
  return Math.abs(a * d - b * c)
}

/**
 * The share of the page area covered by image paint operations, from the CTM at each paint (tracked through save, restore, transform and
 * form XObjects). Overlapping images add up, and the share is capped at 1.
 */
export function imageCoverage(operators: OperatorListLike, pageArea: number): number {
  if (pageArea <= 0) return 0
  const saved: Matrix[] = []
  let current = IDENTITY
  let covered = 0
  for (let index = 0; index < operators.fnArray.length; index += 1) {
    const operator = operators.fnArray[index]
    const args = operators.argsArray[index]
    if (operator === undefined) continue
    if (operator === OPS.save) saved.push(current)
    else if (operator === OPS.restore) current = saved.pop() ?? IDENTITY
    else if (operator === OPS.transform) current = concatenated(matrixOf(args) ?? IDENTITY, current)
    else if (operator === OPS.paintFormXObjectBegin) {
      saved.push(current)
      const formMatrix = Array.isArray(args) ? matrixOf(args[0]) : null
      current = concatenated(formMatrix ?? IDENTITY, current)
    } else if (operator === OPS.paintFormXObjectEnd) current = saved.pop() ?? IDENTITY
    else if (IMAGE_PAINT_OPS.has(operator)) covered += paintedArea(current)
  }
  return Math.min(1, covered / pageArea)
}
