import type { ImportOutcome, RecipeDraft } from '../importOutcome'
import { importUrlSchema } from '../pictures/importUrl'
import type { ImportUrl } from '../pictures/importUrl'
import { displayTotalTime } from '../duration'
import { limitedDraft, outcomeOfDraft } from '../recipeDraftOutcome'
import { plainText, textRows } from '../text'

const MAX_DEPTH = 10

type JsonObject = Readonly<Record<string, unknown>>

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function hasType(node: JsonObject, wanted: string): boolean {
  const type = node['@type']
  return type === wanted || (Array.isArray(type) && type.includes(wanted))
}

function recipeNodes(value: unknown, depth: number): JsonObject[] {
  if (depth > MAX_DEPTH) return []
  if (Array.isArray(value)) return value.flatMap((item: unknown) => recipeNodes(item, depth + 1))
  if (!isObject(value)) return []
  return [...(hasType(value, 'Recipe') ? [value] : []), ...recipeNodes(value['@graph'], depth + 1)]
}

function stringsOf(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [value]
}

function ingredientsOf(node: JsonObject): string[] {
  return stringsOf(node['recipeIngredient'])
    .flatMap((item) => (typeof item === 'string' ? [plainText(item)] : []))
    .filter((item) => item !== '')
}

type InstructionItem =
  | { readonly kind: 'step'; readonly text: string }
  | { readonly kind: 'section'; readonly name: string }

function instructionItems(value: unknown, depth: number): InstructionItem[] {
  if (depth > MAX_DEPTH) return []
  if (typeof value === 'string') return textRows(value).map((text) => ({ kind: 'step', text }))
  if (Array.isArray(value)) return value.flatMap((item: unknown) => instructionItems(item, depth + 1))
  if (!isObject(value)) return []
  if (value['itemListElement'] !== undefined) {
    const heading: InstructionItem[] = hasType(value, 'HowToSection')
      ? [{ kind: 'section', name: typeof value['name'] === 'string' ? plainText(value['name']) : '' }]
      : []
    return [...heading, ...instructionItems(value['itemListElement'], depth + 1)]
  }
  const stepText = value['text'] ?? value['name']
  return typeof stepText === 'string' ? textRows(stepText).map((text) => ({ kind: 'step', text })) : []
}

function instructionsOf(node: JsonObject): string[] {
  const items = instructionItems(node['recipeInstructions'], 0)
  const sectionCount = items.filter((item) => item.kind === 'section').length
  return items
    .flatMap((item) => (item.kind === 'step' ? [item.text] : sectionCount > 1 && item.name !== '' ? [item.name] : []))
}

function yieldOf(value: unknown): string {
  for (const item of stringsOf(value)) {
    const text = typeof item === 'string' ? plainText(item) : typeof item === 'number' ? String(item) : ''
    if (text !== '') return text
  }
  return ''
}

function titleOf(node: JsonObject): string {
  return typeof node['name'] === 'string' ? plainText(node['name']) : ''
}

function imageCandidates(value: unknown, depth: number): unknown[] {
  if (depth > MAX_DEPTH) return []
  if (Array.isArray(value)) return value.flatMap((item: unknown) => imageCandidates(item, depth + 1))
  return isObject(value) ? imageCandidates(value['url'], depth + 1) : [value]
}

function imageUrlOf(node: JsonObject): ImportUrl | null {
  for (const candidate of imageCandidates(node['image'], 0)) {
    const parsed = importUrlSchema.safeParse(candidate)
    if (parsed.success) return parsed.data
  }
  return null
}

function outcomeOf(node: JsonObject): ImportOutcome {
  const draft: RecipeDraft = {
    title: titleOf(node),
    totalTime: displayTotalTime({ total: node['totalTime'], prep: node['prepTime'], cook: node['cookTime'] }),
    yield: yieldOf(node['recipeYield']),
    ingredients: ingredientsOf(node),
    instructions: instructionsOf(node),
    notes: '',
  }
  return outcomeOfDraft(limitedDraft(draft))
}

/** A recipe read from structured data, with the address of its picture when the data names a usable one. */
export interface ExtractedRecipe {
  readonly outcome: ImportOutcome
  readonly imageUrl: ImportUrl | null
}

function extractedOfBlock(block: string): ExtractedRecipe[] {
  try {
    return recipeNodes(JSON.parse(block), 0).map((node) => ({ outcome: outcomeOf(node), imageUrl: imageUrlOf(node) }))
  } catch {
    return []
  }
}

/** Reads schema.org Recipe JSON-LD blocks; prefers the first complete recipe, else the first partial one, else null. */
export function extractRecipe(blocks: readonly string[]): ExtractedRecipe | null {
  let firstPartial: ExtractedRecipe | null = null
  for (const block of blocks) {
    for (const extracted of extractedOfBlock(block)) {
      if (extracted.outcome.kind === 'complete') return extracted
      firstPartial ??= extracted
    }
  }
  return firstPartial
}

/** The recipe chosen by extractRecipe, without its picture. */
export function extractRecipeDraft(blocks: readonly string[]): ImportOutcome | null {
  return extractRecipe(blocks)?.outcome ?? null
}
