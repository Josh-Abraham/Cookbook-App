import { PAGE_BREAK } from '../text/plainText'
import type { PdfPage, PdfTextItem } from './pdfPage'

const SAME_LINE_FRACTION = 0.5
const WORD_GAP_FRACTION = 0.2
const SEGMENT_GAP_FONTS = 1.5
const MIN_GUTTER_TEXT_HEIGHT = 0.4
const MIN_LINES_PER_SIDE = 3
const TABLE_PAIRED_ROWS = 0.5
const TABLE_CELL_FONTS = 6
const GUTTER_CANDIDATES = 20

interface Segment {
  readonly x: number
  readonly right: number
  readonly text: string
}

interface Row {
  readonly y: number
  readonly fontSize: number
  readonly segments: ReadonlyArray<Segment>
}

const EMPTY_ROW: Row = { y: 0, fontSize: 0, segments: [] }

interface Gutter {
  readonly x: number
  readonly start: number
  readonly end: number
}

function joinWithSpacing(parts: ReadonlyArray<{ readonly text: string; readonly space: boolean }>): string {
  return parts.reduce((text, part) => (part.space && !text.endsWith(' ') && !part.text.startsWith(' ') ? `${text} ${part.text}` : text + part.text), '')
}

function segmentsOfLine(items: ReadonlyArray<PdfTextItem>): Segment[] {
  const sorted = [...items].sort((a, b) => a.x - b.x)
  const segments: Segment[] = []
  let parts: Array<{ text: string; space: boolean }> = []
  let first: PdfTextItem | undefined
  let right = 0
  let previous: PdfTextItem | undefined
  const close = (): void => {
    if (first !== undefined) segments.push({ x: first.x, right, text: joinWithSpacing(parts) })
    parts = []
    first = undefined
  }
  for (const item of sorted) {
    const gap = previous === undefined ? 0 : item.x - right
    const fontSize = Math.max(item.fontSize, previous?.fontSize ?? 0)
    if (previous !== undefined && gap > SEGMENT_GAP_FONTS * fontSize) close()
    const startsSegment = first === undefined
    parts.push({ text: item.text, space: !startsSegment && gap > WORD_GAP_FRACTION * item.fontSize })
    first ??= item
    right = startsSegment ? item.x + item.width : Math.max(right, item.x + item.width)
    previous = item
  }
  close()
  return segments
}

/** Items on one baseline (within half a font height) form a row; items far apart in a row become separate segments. */
function buildRows(items: ReadonlyArray<PdfTextItem>): Row[] {
  const visible = items.filter((item) => item.text.trim() !== '').sort((a, b) => a.y - b.y || a.x - b.x)
  const groups: Array<{ y: number; fontSize: number; items: PdfTextItem[] }> = []
  for (const item of visible) {
    const group = groups.at(-1)
    if (group !== undefined && Math.abs(item.y - group.y) <= SAME_LINE_FRACTION * Math.max(item.fontSize, group.fontSize)) {
      group.items.push(item)
      if (item.fontSize > group.fontSize) {
        group.y = item.y
        group.fontSize = item.fontSize
      }
    } else groups.push({ y: item.y, fontSize: item.fontSize, items: [item] })
  }
  return groups.map((group) => ({ y: group.y, fontSize: group.fontSize, segments: segmentsOfLine(group.items) }))
}

function crosses(row: Row, x: number): boolean {
  return row.segments.some((segment) => segment.x < x && x < segment.right)
}

function candidateGutterXs(rows: ReadonlyArray<Row>): number[] {
  const segments = rows.flatMap((row) => row.segments)
  const edges = [...new Set(segments.flatMap((segment) => [segment.x, segment.right]))].sort((a, b) => a - b)
  const gaps = edges.slice(1).map((edge, index) => {
    const from = edges[index] ?? edge
    const middle = (from + edge) / 2
    return { middle, width: edge - from, coverage: segments.filter((segment) => segment.x < middle && middle < segment.right).length }
  })
  return gaps
    .sort((a, b) => a.coverage - b.coverage || b.width - a.width)
    .slice(0, GUTTER_CANDIDATES)
    .map((gap) => gap.middle)
}

function sidesOf(row: Row, x: number): { readonly left: boolean; readonly right: boolean } {
  return { left: row.segments.some((segment) => segment.right <= x), right: row.segments.some((segment) => segment.x >= x) }
}

function longestClearRun(rows: ReadonlyArray<Row>, x: number): { readonly start: number; readonly end: number } | null {
  let best: { start: number; end: number } | null = null
  let start = -1
  const height = (run: { start: number; end: number }): number => (rows[run.end]?.y ?? 0) - (rows[run.start]?.y ?? 0)
  for (let index = 0; index <= rows.length; index += 1) {
    const clear = index < rows.length && !crosses(rows[index] ?? EMPTY_ROW, x)
    if (clear && start < 0) start = index
    if (!clear && start >= 0) {
      const run = { start, end: index - 1 }
      if (best === null || height(run) > height(best)) best = run
      start = -1
    }
  }
  return best
}

function median(values: ReadonlyArray<number>): number {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)] ?? 0
}

/** True when most rows in the run have text on both sides and the left cells are short: a quantity and name table, not columns. */
function isTable(rows: ReadonlyArray<Row>, gutter: Gutter): boolean {
  const run = rows.slice(gutter.start, gutter.end + 1)
  const paired = run.filter((row) => {
    const sides = sidesOf(row, gutter.x)
    return sides.left && sides.right
  })
  const leftWidths = paired.map((row) => row.segments.filter((segment) => segment.right <= gutter.x).reduce((width, segment) => Math.max(width, segment.right - segment.x), 0))
  return paired.length > TABLE_PAIRED_ROWS * run.length && median(leftWidths) <= TABLE_CELL_FONTS * median(paired.map((row) => row.fontSize))
}

function findGutter(rows: ReadonlyArray<Row>): Gutter | null {
  const firstY = rows[0]?.y ?? 0
  const textHeight = (rows.at(-1)?.y ?? 0) - firstY
  if (textHeight <= 0) return null
  let best: (Gutter & { readonly height: number }) | null = null
  for (const x of candidateGutterXs(rows)) {
    const run = longestClearRun(rows, x)
    if (run === null) continue
    const inRun = rows.slice(run.start, run.end + 1)
    const height = (rows[run.end]?.y ?? 0) - (rows[run.start]?.y ?? 0)
    const left = inRun.filter((row) => sidesOf(row, x).left).length
    const right = inRun.filter((row) => sidesOf(row, x).right).length
    const valid = height >= MIN_GUTTER_TEXT_HEIGHT * textHeight && left >= MIN_LINES_PER_SIDE && right >= MIN_LINES_PER_SIDE
    if (valid && (best === null || height > best.height)) best = { x, start: run.start, end: run.end, height }
  }
  return best === null || isTable(rows, best) ? null : best
}

function lineOf(segments: ReadonlyArray<Segment>): string {
  return segments.map((segment) => segment.text).join(' ')
}

/** Rows above and below the column block in y order; inside it the left column, then the right. Rows that cross the gutter stay in place. */
function inReadingOrder(rows: ReadonlyArray<Row>, gutter: Gutter | null): string[] {
  if (gutter === null) return rows.map((row) => lineOf(row.segments))
  const lines: string[] = []
  let index = 0
  while (index < rows.length) {
    const row = rows[index]
    if (row === undefined) break
    if (crosses(row, gutter.x)) {
      lines.push(lineOf(row.segments))
      index += 1
      continue
    }
    const block: Row[] = []
    while (index < rows.length && !crosses(rows[index] ?? EMPTY_ROW, gutter.x)) {
      block.push(rows[index] ?? EMPTY_ROW)
      index += 1
    }
    for (const side of ['left', 'right'] as const) {
      for (const blockRow of block) {
        const onSide = blockRow.segments.filter((segment) => (side === 'left' ? segment.x < gutter.x : segment.x >= gutter.x))
        if (onSide.length > 0) lines.push(lineOf(onSide))
      }
    }
  }
  return lines
}

/** The page's text lines in reading order: columns left then right, table rows kept whole. */
export function pageLines(page: PdfPage): string[] {
  const rows = buildRows(page.items)
  return inReadingOrder(rows, findGutter(rows))
}

/** All pages as plain text, lines in reading order, pages separated by form feeds. */
export function pagesToText(pages: ReadonlyArray<PdfPage>): string {
  return pages.map((page) => pageLines(page).join('\n')).join(PAGE_BREAK)
}
