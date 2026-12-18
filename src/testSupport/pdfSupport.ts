import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { z } from 'zod'
import type { ImportOutcome, RecipeDraft } from '../importing/importOutcome'
import type { PdfPage, PdfTextItem } from '../importing/pdf/pdfPage'

const textItemSchema = z.object({ text: z.string(), x: z.number(), y: z.number(), width: z.number(), fontSize: z.number() })
const pageSchema = z.object({ pageNumber: z.number(), width: z.number(), height: z.number(), imageCoverage: z.number().default(0), items: z.array(textItemSchema) })
const positionedFixtureSchema = z.object({ description: z.string(), expectedLines: z.array(z.string()), pages: z.array(pageSchema) })

export type PositionedFixture = z.infer<typeof positionedFixtureSchema>

export function readTextFixture(name: string): string {
  return readFileSync(new URL(`../importing/fixtures/text/${name}`, import.meta.url), 'utf8')
}

export function readPdfFixture(name: string): Uint8Array {
  return new Uint8Array(readFileSync(new URL(`../importing/fixtures/pdf/${name}`, import.meta.url)))
}

export function readPositionedFixture(name: string): PositionedFixture {
  return positionedFixtureSchema.parse(JSON.parse(readFileSync(new URL(`../importing/fixtures/positioned/${name}`, import.meta.url), 'utf8')))
}

export function textItem(text: string, x: number, y: number, overrides: Partial<PdfTextItem> = {}): PdfTextItem {
  return { text, x, y, width: text.length * 6, fontSize: 12, ...overrides }
}

/** A page with one full-width line of text per entry, 20 points apart. */
export function pageOfLines(lines: ReadonlyArray<string>, pageNumber = 1): PdfPage {
  return {
    pageNumber,
    width: 612,
    height: 792,
    imageCoverage: 0,
    items: lines.map((line, index) => textItem(line, 72, 100 + index * 20)),
  }
}

export function pageOfItems(items: ReadonlyArray<PdfTextItem>, pageNumber = 1): PdfPage {
  return { pageNumber, width: 612, height: 792, imageCoverage: 0, items }
}

export function draftOf(outcome: ImportOutcome | null): RecipeDraft {
  if (outcome === null) throw new Error('expected an outcome, got null')
  return outcome.draft
}

export function pdfHeaderBytes(extra = ''): Uint8Array {
  return new TextEncoder().encode(`%PDF-1.7\n${extra}`)
}

export const RECIPE_LINES = [
  'Pancakes',
  'Serves 4',
  'Ingredients',
  '2 cups flour',
  '2 eggs',
  'Instructions',
  'Mix everything together and fry in a hot pan until golden brown on both sides.',
] as const

const PASSWORD_PADDING = Uint8Array.from([
  0x28, 0xbf, 0x4e, 0x5e, 0x4e, 0x75, 0x8a, 0x41, 0x64, 0x00, 0x4e, 0x56, 0xff, 0xfa, 0x01, 0x08, 0x2e, 0x2e, 0x00, 0xb6, 0xd0, 0x68, 0x3e, 0x80, 0x2f, 0x0c,
  0xa9, 0xfe, 0x64, 0x53, 0x69, 0x7a,
])

function rc4(key: Uint8Array, data: Uint8Array): Uint8Array {
  const state = Uint8Array.from({ length: 256 }, (_, index) => index)
  let swap = 0
  for (let index = 0; index < 256; index += 1) {
    swap = (swap + (state[index] ?? 0) + (key[index % key.length] ?? 0)) & 255
    const held = state[index] ?? 0
    state[index] = state[swap] ?? 0
    state[swap] = held
  }
  let first = 0
  let second = 0
  return data.map((byte) => {
    first = (first + 1) & 255
    second = (second + (state[first] ?? 0)) & 255
    const held = state[first] ?? 0
    state[first] = state[second] ?? 0
    state[second] = held
    return byte ^ (state[((state[first] ?? 0) + (state[second] ?? 0)) & 255] ?? 0)
  })
}

function md5(...parts: Uint8Array[]): Uint8Array {
  const hash = createHash('md5')
  for (const part of parts) hash.update(part)
  return new Uint8Array(hash.digest())
}

function paddedPassword(password: string): Uint8Array {
  const bytes = new TextEncoder().encode(password).slice(0, 32)
  return Uint8Array.from([...bytes, ...PASSWORD_PADDING].slice(0, 32))
}

function hex(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('hex')
}

/** A one-page PDF with RC4 40-bit standard security (revision 2). With a non-empty user password it needs that password to open; with "" only owner restrictions apply. */
export function encryptedPdfBytes(userPassword: string): Uint8Array {
  const permissions = -4
  const permissionBytes = Uint8Array.from([permissions & 255, (permissions >> 8) & 255, (permissions >> 16) & 255, (permissions >> 24) & 255])
  const documentId = Uint8Array.from({ length: 16 }, (_, index) => index + 1)
  const ownerKey = md5(paddedPassword('owner-password')).slice(0, 5)
  const ownerEntry = rc4(ownerKey, paddedPassword(userPassword))
  const fileKey = md5(paddedPassword(userPassword), ownerEntry, permissionBytes, documentId).slice(0, 5)
  const userEntry = rc4(fileKey, PASSWORD_PADDING)
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>',
    `<< /Filter /Standard /V 1 /R 2 /O <${hex(ownerEntry)}> /U <${hex(userEntry)}> /P ${permissions} >>`,
  ]
  let body = '%PDF-1.4\n'
  const offsets: number[] = []
  objects.forEach((object, index) => {
    offsets.push(body.length)
    body += `${index + 1} 0 obj\n${object}\nendobj\n`
  })
  const xrefAt = body.length
  const entries = offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${entries}`
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Encrypt 4 0 R /ID [<${hex(documentId)}> <${hex(documentId)}>] >>\nstartxref\n${xrefAt}\n%%EOF\n`
  return new TextEncoder().encode(body)
}

/** A PDF whose pages draw the given content-stream operators in Helvetica. */
export function pdfWithPageContents(contents: ReadonlyArray<string>): Uint8Array {
  const pageObjectNumbers = contents.map((_, index) => 4 + index * 2)
  const objects: string[] = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${pageObjectNumbers.map((number) => `${number} 0 R`).join(' ')}] /Count ${contents.length} >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    ...contents.flatMap((content, index) => [
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + index * 2} 0 R >>`,
      `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    ]),
  ]
  let body = '%PDF-1.4\n'
  const offsets: number[] = []
  objects.forEach((object, index) => {
    offsets.push(body.length)
    body += `${index + 1} 0 obj\n${object}\nendobj\n`
  })
  const xrefAt = body.length
  const entries = offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${entries}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`
  return new TextEncoder().encode(body)
}

export function textShowOperators(texts: ReadonlyArray<string>): string {
  return `BT /F1 10 Tf 10 780 Td ${texts.map((text) => `(${text}) Tj 0 -0.01 Td`).join(' ')} ET`
}
