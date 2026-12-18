import type { ImportOutcome, RecipeDraft } from '../importOutcome'
import { limitedDraft, outcomeOfDraft } from '../recipeDraftOutcome'
import { ingredientText } from '../text'
import { noiseFreeLines } from './recipeNoise'
import { extractMetadata } from './recipeMetadata'
import { headingKind, isIngredientLike, joinWrappedLines, stripMarkers } from './recipeLines'
import { COOKING_VERBS, LIMITS, PATTERNS } from './ruleTables'

interface Rows {
  readonly ingredients: string[]
  readonly instructions: string[]
  readonly notes: string[]
}

function wordCount(line: string): number {
  return line.split(' ').length
}

function startsWithQuantity(line: string): boolean {
  return PATTERNS.quantityStart.test(line)
}

function isSubHeading(line: string): boolean {
  if (startsWithQuantity(line) || wordCount(line) > LIMITS.subHeadingWords) return false
  return line.endsWith(':') || PATTERNS.allCaps.test(line)
}

function isTitleCandidate(line: string): boolean {
  return line.length <= LIMITS.titleChars
}

/** A line that stands alone after "Step 3" or "2." gets the text of the line that follows it. */
function withMarkerTextJoined(lines: ReadonlyArray<string>): string[] {
  const result: string[] = []
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? ''
    const next = lines[index + 1]
    const bare = stripMarkers(line)
    if (bare.numbered && bare.text === '' && next !== undefined && headingKind(next) === null) {
      result.push(`${line} ${next}`)
      index += 1
    } else result.push(line)
  }
  return result
}

function addRow(rows: string[], line: string): void {
  const text = stripMarkers(line).text
  if (text !== '') rows.push(text)
}

/** The line just above a second recipe's "Ingredients" heading is that recipe's title, not a step of the first. */
function dropNextRecipeTitle(target: string[] | null): void {
  const last = target?.at(-1)
  if (target !== null && last !== undefined && isTitleCandidate(last) && !PATTERNS.sentenceEnd.test(last)) target.pop()
}

function rowsOfSections(lines: ReadonlyArray<string>): Rows {
  const ingredients: string[] = []
  const instructions: string[] = []
  const notes: string[] = []
  let target: string[] | null = null
  let seenIngredients = false
  let seenInstructions = false
  for (const line of lines) {
    const kind = headingKind(line)
    if (kind === 'ingredients') {
      if (seenInstructions) {
        dropNextRecipeTitle(target)
        break
      }
      if (seenIngredients) ingredients.push(line.replace(/\s*:$/, ''))
      seenIngredients = true
      target = ingredients
    } else if (kind === 'instructions') {
      seenInstructions = true
      target = instructions
    } else if (kind === 'notes') target = notes
    else if (kind === 'dropped') target = null
    else if (target !== null) {
      if (isSubHeading(line)) target.push(line)
      else addRow(target, line)
    }
  }
  return { ingredients, instructions, notes }
}

function rowsWithoutSections(lines: ReadonlyArray<string>): Rows {
  const ingredients: string[] = []
  const instructions: string[] = []
  for (const line of lines) {
    const { text, numbered } = stripMarkers(line)
    if (text === '') continue
    if (numbered) instructions.push(text)
    else if (isIngredientLike(text)) ingredients.push(text)
    else if (PATTERNS.sentenceEnd.test(text)) instructions.push(text)
  }
  return { ingredients, instructions, notes: [] }
}

function looksLikeRecipeStep(line: string): boolean {
  const { text, numbered } = stripMarkers(line)
  const firstWord = text.split(' ')[0]?.toLowerCase().replace(/[^\p{L}]/gu, '') ?? ''
  return numbered || COOKING_VERBS.has(firstWord)
}

function isSectionStart(line: string): boolean {
  const kind = headingKind(line)
  return kind === 'ingredients' || kind === 'instructions'
}

function titleAndBody(lines: ReadonlyArray<string>): { readonly title: string; readonly body: ReadonlyArray<string>; readonly sectioned: boolean } {
  const firstSection = lines.findIndex(isSectionStart)
  if (firstSection >= 0) {
    const title = lines.slice(0, firstSection).find(isTitleCandidate) ?? ''
    return { title, body: lines.slice(firstSection), sectioned: true }
  }
  const [first, ...rest] = lines
  const usable = first !== undefined && isTitleCandidate(first) && stripMarkers(first).text === first
  return usable ? { title: first, body: rest, sectioned: false } : { title: '', body: lines, sectioned: false }
}

/** Parses cleaned lines (see noiseFreeLines) into a draft; null when neither ingredients nor steps were found. */
export function parseCleanedLines(cleaned: ReadonlyArray<string>): ImportOutcome | null {
  const joined = joinWrappedLines(cleaned)
  const { remaining, yield: yieldText, totalTime } = extractMetadata(joined)
  const { title, body, sectioned } = titleAndBody(withMarkerTextJoined(remaining))
  const { ingredients, instructions, notes } = sectioned ? rowsOfSections(body) : rowsWithoutSections(body)
  if (ingredients.length === 0 && instructions.length === 0) return null
  if (!sectioned && ingredients.length === 0 && !body.some(looksLikeRecipeStep)) return null
  const draft: RecipeDraft = { title, totalTime, yield: yieldText, ingredients: ingredients.map(ingredientText), instructions, notes: notes.join('\n') }
  return outcomeOfDraft(limitedDraft(draft))
}

/** Reads a recipe from plain text (pasted, or from a PDF with pages split by form feeds). No model, rules only. */
export function parseRecipeText(text: string): ImportOutcome | null {
  return parseCleanedLines(noiseFreeLines(text))
}
