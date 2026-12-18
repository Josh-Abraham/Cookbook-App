import { LIMITS, NOISE_LINES, PATTERNS } from './ruleTables'
import { splitPages } from './plainText'

function isNoiseAnywhere(line: string): boolean {
  return (
    NOISE_LINES.includes(line.toLowerCase()) ||
    PATTERNS.url.test(line) ||
    PATTERNS.pageNumberAnywhere.test(line) ||
    PATTERNS.printHeaderDate.test(line)
  )
}

function nonBlankIndexes(page: ReadonlyArray<string>): number[] {
  return page.flatMap((line, index) => (line === '' ? [] : [index]))
}

interface EdgeWindows {
  readonly top: ReadonlyArray<number>
  readonly bottom: ReadonlyArray<number>
}

function edgeWindows(page: ReadonlyArray<string>): EdgeWindows {
  const indexes = nonBlankIndexes(page)
  return { top: indexes.slice(0, LIMITS.edgeLines), bottom: indexes.slice(-LIMITS.edgeLines) }
}

function repeatedAtEdges(pages: ReadonlyArray<ReadonlyArray<string>>): ReadonlySet<string> {
  const pagesPerKey = new Map<string, number>()
  for (const page of pages) {
    const { top, bottom } = edgeWindows(page)
    const keys = new Set([...top, ...bottom].map((index) => (page[index] ?? '').toLowerCase()))
    for (const key of keys) pagesPerKey.set(key, (pagesPerKey.get(key) ?? 0) + 1)
  }
  return new Set([...pagesPerKey].filter(([, count]) => count >= 2).map(([key]) => key))
}

function dropAtEdges(page: ReadonlyArray<string>, repeated: ReadonlySet<string>, keptAsTitle: number | undefined): string[] {
  const { top, bottom } = edgeWindows(page)
  const dropped = new Set<number>()
  for (const index of [...top, ...bottom]) if (PATTERNS.pageNumberAtEdge.test(page[index] ?? '')) dropped.add(index)
  for (const key of repeated) {
    const first = top.find((index) => (page[index] ?? '').toLowerCase() === key)
    const last = bottom.findLast((index) => (page[index] ?? '').toLowerCase() === key)
    if (first !== undefined && first !== keptAsTitle) dropped.add(first)
    if (last !== undefined && last !== keptAsTitle) dropped.add(last)
  }
  return page.filter((_, index) => !dropped.has(index))
}

function comparable(line: string): string {
  return line.replace(/\s+/g, ' ').trim().toLowerCase()
}

/** Removes "(continued)"-style markers: a line left empty or equal to the title is dropped, any other keeps what remains (a heading, say). */
function withoutContinuationMarkers(pages: ReadonlyArray<ReadonlyArray<string>>): string[][] {
  const title = comparable(pages[0]?.find((line) => line !== '') ?? '')
  return pages.map((page) =>
    page.flatMap((line) => {
      const stripped = line.replace(PATTERNS.continuationMarker, '').trim()
      if (stripped === line) return [line]
      return stripped === '' || comparable(stripped) === title ? [] : [stripped]
    }),
  )
}

/** Normalized lines of all pages with continuation markers, print headers (except a first-page line that can be the title), footers, page numbers, URLs and "Print" buttons removed. Blank lines are kept. */
export function noiseFreeLines(text: string): string[] {
  const pages = withoutContinuationMarkers(
    splitPages(text).map((page) => page.map((line) => line.replace(PATTERNS.printHeaderDatePrefix, '')).filter((line) => !isNoiseAnywhere(line))),
  )
  const repeated = repeatedAtEdges(pages)
  return pages.flatMap((page, pageIndex) => dropAtEdges(page, repeated, pageIndex === 0 ? nonBlankIndexes(page)[0] : undefined))
}
