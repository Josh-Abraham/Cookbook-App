import { OPS } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { describe, expect, it } from 'vitest'
import { pdfWithPageContents, textShowOperators } from '../../testSupport/pdfSupport'
import { extractPdfText } from './extractPdfText'
import { imageCoverage } from './imageCoverage'
import type { OperatorListLike } from './imageCoverage'

type Step = readonly [number, unknown?]

const PAGE_AREA = 612 * 792

function listOf(...steps: ReadonlyArray<Step>): OperatorListLike {
  return { fnArray: steps.map(([operator]) => operator), argsArray: steps.map(([, args]) => args) }
}

const scale = (width: number, height: number): Step => [OPS.transform, [width, 0, 0, height, 0, 0]]
const paint: Step = [OPS.paintImageXObject, ['img', 1, 1]]

describe('imageCoverage on operator lists', () => {
  it('is 0 for an empty list and for a zero or negative page area', () => {
    expect(imageCoverage(listOf(), PAGE_AREA)).toBe(0)
    expect(imageCoverage(listOf(scale(612, 792), paint), 0)).toBe(0)
    expect(imageCoverage(listOf(scale(612, 792), paint), -5)).toBe(0)
  })

  it('measures a full-page image as 1 and half a page as 0.5', () => {
    expect(imageCoverage(listOf(scale(612, 792), paint), PAGE_AREA)).toBeCloseTo(1)
    expect(imageCoverage(listOf(scale(612, 396), paint), PAGE_AREA)).toBeCloseTo(0.5)
  })

  it('counts all three paint operations', () => {
    for (const operator of [OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject]) {
      expect(imageCoverage(listOf(scale(612, 396), [operator, []]), PAGE_AREA)).toBeCloseTo(0.5)
    }
  })

  it('ignores a rotation: the area is the determinant', () => {
    const rotated: Step = [OPS.transform, [0, 396, -612, 0, 612, 0]]
    expect(imageCoverage(listOf(rotated, paint), PAGE_AREA)).toBeCloseTo(0.5)
  })

  it('ignores the sign of a flip', () => {
    expect(imageCoverage(listOf([OPS.transform, [612, 0, 0, -396, 0, 396]], paint), PAGE_AREA)).toBeCloseTo(0.5)
  })

  it('restores the transform after restore, so a later image is not scaled by an earlier one', () => {
    const operators = listOf([OPS.save], scale(612, 396), paint, [OPS.restore], scale(306, 396), paint)
    expect(imageCoverage(operators, PAGE_AREA)).toBeCloseTo(0.5 + 0.25)
  })

  it('without a restore the transforms compound', () => {
    const operators = listOf(scale(612, 396), paint, scale(0.5, 1), paint)
    expect(imageCoverage(operators, PAGE_AREA)).toBeCloseTo(0.5 + 0.25)
  })

  it('handles nested save and restore', () => {
    const operators = listOf([OPS.save], scale(0.5, 0.5), [OPS.save], scale(0.5, 0.5), [OPS.restore], scale(612, 396), paint, [OPS.restore], scale(612, 396), paint)
    expect(imageCoverage(operators, PAGE_AREA)).toBeCloseTo(0.125 + 0.5)
  })

  it('returns to identity on a restore with nothing saved', () => {
    const operators = listOf(scale(612, 396), [OPS.restore], [OPS.restore], scale(612, 396), paint)
    expect(imageCoverage(operators, PAGE_AREA)).toBeCloseTo(0.5)
  })

  it('applies a form XObject matrix to the images inside it and drops it at the end', () => {
    const operators = listOf(
      [OPS.paintFormXObjectBegin, [[0.5, 0, 0, 1, 0, 0]]],
      scale(612, 396),
      paint,
      [OPS.paintFormXObjectEnd],
      scale(612, 198),
      paint,
    )
    expect(imageCoverage(operators, PAGE_AREA)).toBeCloseTo(0.25 + 0.25)
  })

  it('does not let a transform inside a form leak out of it', () => {
    const operators = listOf([OPS.paintFormXObjectBegin, [null]], scale(0.1, 0.1), [OPS.paintFormXObjectEnd], scale(612, 792), paint)
    expect(imageCoverage(operators, PAGE_AREA)).toBeCloseTo(1)
  })

  it('adds up overlapping images and caps the share at 1', () => {
    const operators = listOf(scale(612, 792), paint, paint, paint)
    expect(imageCoverage(operators, PAGE_AREA)).toBe(1)
  })

  it('ignores a transform with malformed arguments', () => {
    const operators = listOf([OPS.transform, 'nonsense'], [OPS.transform, [1, 2, 3]], [OPS.transform, ['a', 0, 0, 1, 0, 0]], scale(612, 396), paint)
    expect(imageCoverage(operators, PAGE_AREA)).toBeCloseTo(0.5)
  })

  it('ignores operators it does not know', () => {
    expect(imageCoverage(listOf([OPS.showText, []], [OPS.fill]), PAGE_AREA)).toBe(0)
  })
})

const GRAY_PIXEL = 'BI /W 1 /H 1 /CS /G /BPC 8 ID \u0080 EI'
const imageDrawn = (width: number, height: number): string => `q ${width} 0 0 ${height} 0 0 cm ${GRAY_PIXEL} Q`

async function coverageOfPage(content: string): Promise<number> {
  const result = await extractPdfText(pdfWithPageContents([content]))
  if (!result.ok) throw new Error(`extraction failed: ${result.failure}`)
  return result.pages[0]?.imageCoverage ?? Number.NaN
}

describe('imageCoverage through pdf.js on a real PDF', () => {
  it('is 0 for a page with text only', async () => {
    expect(await coverageOfPage(textShowOperators(['hello world']))).toBe(0)
  })

  it('measures a full-page inline image as 1', async () => {
    expect(await coverageOfPage(imageDrawn(612, 792))).toBeCloseTo(1)
  })

  it('measures a half-page inline image as 0.5', async () => {
    expect(await coverageOfPage(imageDrawn(612, 396))).toBeCloseTo(0.5)
  })

  it('tracks save and restore across two images', async () => {
    expect(await coverageOfPage(`${imageDrawn(612, 396)} ${imageDrawn(306, 396)}`)).toBeCloseTo(0.75)
  })

  it('caps overlapping full-page images at 1', async () => {
    expect(await coverageOfPage(`${imageDrawn(612, 792)} ${imageDrawn(612, 792)}`)).toBe(1)
  })
})
