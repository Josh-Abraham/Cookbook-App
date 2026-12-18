import { formatMinutes } from '../duration'
import { FRACTION_CHARS, HOUR_WORDS, METADATA_LABELS, PATTERNS, SERVES_LABELS, VULGAR_FRACTIONS } from './ruleTables'
import type { MetadataField } from './ruleTables'

interface LabelledValue {
  readonly field: MetadataField
  readonly label: string
  readonly value: string
}

const FIELDS: ReadonlyArray<MetadataField> = ['yield', 'prep', 'cook', 'total']

const LABELS: ReadonlyArray<{ readonly field: MetadataField; readonly label: string }> = FIELDS.flatMap((field) =>
  METADATA_LABELS[field].map((label) => ({ field, label })),
).sort((a, b) => b.label.length - a.label.length)

function escaped(label: string): string {
  return label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

const LABEL_PATTERN = LABELS.map(({ label }) => escaped(label)).join('|')
const LABEL_AND_VALUE = new RegExp(`^(${LABEL_PATTERN})(\\s*[:\\-–]\\s*|\\s+)(.+)$`, 'i')
const OTHER_LABEL_PATTERN = LABELS.filter(({ label }) => !SERVES_LABELS.includes(label)).map(({ label }) => escaped(label)).join('|')
const SERVES_LABEL_PATTERN = SERVES_LABELS.map(escaped).join('|')

/** "servings" right after a number is that number's unit ("6 servings"), not the start of another field. */
const BEFORE_LABEL = new RegExp(
  `\\s+(?=(?:${OTHER_LABEL_PATTERN})\\b)|(?<![\\d${FRACTION_CHARS}])\\s+(?=(?:${SERVES_LABEL_PATTERN})\\b)`,
  'i',
)
const LABEL_ALONE = new RegExp(`^(${LABEL_PATTERN})\\s*:?$`, 'i')

function numberOf(text: string): number {
  const mixed = /^(\d+)\s+(\d)\/(\d)$/.exec(text)
  if (mixed !== null) return Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3])
  const fraction = /^(\d)\/(\d)$/.exec(text)
  if (fraction !== null) return Number(fraction[1]) / Number(fraction[2])
  const vulgar = [...text].find((character) => character in VULGAR_FRACTIONS)
  return Number(/[\d.]+/.exec(text)?.[0] ?? 0) + (vulgar === undefined ? 0 : (VULGAR_FRACTIONS[vulgar] ?? 0))
}

/** Whole minutes in a text such as "1 hr 30 min" or "1½ hours"; null for anything else, including ranges. */
export function minutesOf(text: string): number | null {
  const lower = text.toLowerCase()
  const tokens = [...lower.matchAll(PATTERNS.timeToken)]
  if (tokens.length === 0) return null
  if (!PATTERNS.timeConnector.test(lower.replace(PATTERNS.timeToken, ' '))) return null
  const minutes = tokens.reduce((sum, token) => {
    const unit = token[2] ?? ''
    return sum + numberOf(token[1] ?? '') * (HOUR_WORDS.has(unit) ? 60 : 1)
  }, 0)
  return Math.round(minutes)
}

function looksLikeTime(text: string): boolean {
  const lower = text.toLowerCase()
  const hasNumberAndUnit = /\d/.test(lower) && /hour|hr|min|\d\s*[hm](?![a-z])/.test(lower)
  return hasNumberAndUnit && lower.replace(PATTERNS.timeUnitWords, '').replace(PATTERNS.timeFiller, '') === ''
}

function labelledValue(text: string): LabelledValue | null {
  const match = LABEL_AND_VALUE.exec(text)
  const label = match?.[1]?.toLowerCase()
  const separator = match?.[2]
  const value = match?.[3]?.trim()
  if (label === undefined || separator === undefined || value === undefined || value === '') return null
  const field = LABELS.find((entry) => entry.label === label)?.field
  if (field === undefined || PATTERNS.sentenceEnd.test(value)) return null
  const validYield = separator.includes(':') || PATTERNS.quantityStart.test(value)
  return (field === 'yield' ? validYield : looksLikeTime(value)) ? { field, label, value } : null
}

function labelledValuesOf(line: string): ReadonlyArray<LabelledValue> | null {
  const pieces = line
    .split(PATTERNS.metadataSeparator)
    .flatMap((piece) => piece.split(BEFORE_LABEL))
    .filter((piece) => piece !== '')
  if (pieces.length > 1) {
    const each = pieces.map(labelledValue)
    if (each.every((entry) => entry !== null)) return each
  }
  const single = labelledValue(line)
  return single === null ? null : [single]
}

/** True when the whole line is metadata such as "Serves 4" or "Prep: 10 min | Cook: 20 min". */
export function isMetadataLine(line: string): boolean {
  return labelledValuesOf(line) !== null
}

function yieldText(entry: LabelledValue): string {
  return SERVES_LABELS.includes(entry.label) && PATTERNS.plainNumber.test(entry.value) ? `Serves ${entry.value}` : entry.value
}

function timeText(value: string): string {
  const minutes = minutesOf(value)
  return minutes === null || minutes === 0 ? value : formatMinutes(minutes)
}

function totalTimeOf(found: Partial<Record<MetadataField, string>>): string {
  if (found.total !== undefined) return timeText(found.total)
  const prep = found.prep === undefined ? null : minutesOf(found.prep)
  const cook = found.cook === undefined ? null : minutesOf(found.cook)
  return prep !== null && cook !== null && prep + cook > 0 ? formatMinutes(prep + cook) : ''
}

/** Lines without metadata, plus the yield and total time they stated. First mention of each field wins. */
export function extractMetadata(lines: ReadonlyArray<string>): { readonly remaining: string[]; readonly yield: string; readonly totalTime: string } {
  const found: Partial<Record<MetadataField, string>> = {}
  const remaining: string[] = []
  const record = (entries: ReadonlyArray<LabelledValue>): void => {
    for (const entry of entries) found[entry.field] ??= entry.field === 'yield' ? yieldText(entry) : entry.value
  }
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? ''
    const next = lines[index + 1]
    const labelAlone = LABEL_ALONE.exec(line)?.[1]
    const combined = labelAlone !== undefined && next !== undefined ? labelledValuesOf(`${labelAlone} ${next}`) : null
    const entries = combined ?? labelledValuesOf(line)
    if (entries === null) {
      remaining.push(line)
      continue
    }
    record(entries)
    if (combined !== null) index += 1
  }
  return { remaining, yield: found.yield ?? '', totalTime: totalTimeOf(found) }
}
