import { isMetadataLine } from './recipeMetadata'
import { HEADING_WORDS, LIMITS, PATTERNS } from './ruleTables'
import type { HeadingKind } from './ruleTables'

const HEADING_KINDS: ReadonlyArray<HeadingKind> = ['ingredients', 'instructions', 'notes', 'dropped']

const KIND_OF_HEADING: ReadonlyMap<string, HeadingKind> = new Map(
  HEADING_KINDS.flatMap((kind) => HEADING_WORDS[kind].map((word): [string, HeadingKind] => [word, kind])),
)

/** The section a whole line names ("Ingredients", "METHOD:"), or null when it is not a heading. */
export function headingKind(line: string): HeadingKind | null {
  const key = line.replace(/[’‘]/g, "'").replace(/\s*:$/, '').toLowerCase()
  return KIND_OF_HEADING.get(key) ?? null
}

/** The text of a line with any leading bullet and numbering removed, and what was removed. */
export interface StrippedLine {
  readonly text: string
  readonly numbered: boolean
  readonly bulleted: boolean
}

export function stripMarkers(line: string): StrippedLine {
  const withoutBullet = line.replace(PATTERNS.bullet, '')
  const marker = PATTERNS.numberedMarker.exec(withoutBullet) ?? PATTERNS.stepMarker.exec(withoutBullet)
  return {
    text: marker === null ? withoutBullet : withoutBullet.slice(marker[0].length),
    numbered: marker !== null,
    bulleted: withoutBullet !== line,
  }
}

function isStructural(line: string): boolean {
  return headingKind(line) !== null || isMetadataLine(line)
}

function wrapsOnto(current: string, next: string): boolean {
  return (
    !PATTERNS.wrapBlockingEnd.test(current) &&
    PATTERNS.lowercaseStart.test(next) &&
    stripMarkers(next).text === next &&
    !isStructural(current) &&
    !isStructural(next)
  )
}

/** True for a line that reads as an ingredient: starts with a quantity, does not end in a period, and is short. */
export function isIngredientLike(text: string): boolean {
  return PATTERNS.quantityStart.test(text) && !text.endsWith('.') && text.split(' ').length <= LIMITS.ingredientWords
}

/** Joins a line onto the one before it when the layout wrapped a sentence. Ingredient lines are never joined. Blank lines are dropped. */
export function joinWrappedLines(lines: ReadonlyArray<string>): string[] {
  const joined: string[] = []
  let section: HeadingKind | null = null
  let previousWasBlank = true
  for (const line of lines) {
    if (line === '') {
      previousWasBlank = true
      continue
    }
    const last = joined.at(-1)
    const lastIsIngredient = section === 'ingredients' || (section === null && last !== undefined && isIngredientLike(stripMarkers(last).text))
    if (last !== undefined && !previousWasBlank && !lastIsIngredient && wrapsOnto(last, line)) joined[joined.length - 1] = `${last} ${line}`
    else joined.push(line)
    section = headingKind(line) ?? section
    previousWasBlank = false
  }
  return joined
}
