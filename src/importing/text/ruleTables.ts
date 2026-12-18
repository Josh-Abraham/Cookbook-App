/** Every rule the plain-text recipe parser uses. Heading words and labels are lower case; matching ignores case. */

export const HEADING_WORDS = {
  ingredients: ['ingredients', 'ingredient list', 'what you need', "what you'll need", 'what you will need', 'you will need', "you'll need"],
  instructions: ['instructions', 'directions', 'method', 'preparation', 'steps', 'procedure', 'how to make it', 'cooking instructions'],
  notes: ['notes', 'note', 'tips', 'tip', 'recipe notes', "chef's notes", "cook's notes", 'recipe tips'],
  dropped: ['nutrition', 'nutrition facts', 'nutrition information', 'nutritional information', 'equipment', 'equipment needed'],
} as const

export type HeadingKind = keyof typeof HEADING_WORDS

export const METADATA_LABELS = {
  yield: ['serves', 'servings', 'serving', 'makes', 'yield', 'yields'],
  prep: ['prep time', 'preparation time', 'prep'],
  cook: ['cook time', 'cooking time', 'cook'],
  total: ['total time', 'ready in', 'total'],
} as const

export type MetadataField = keyof typeof METADATA_LABELS

export const SERVES_LABELS: ReadonlyArray<string> = ['serves', 'servings', 'serving']

export const COOKING_VERBS: ReadonlySet<string> = new Set([
  'add', 'bake', 'beat', 'blend', 'boil', 'bring', 'broil', 'chill', 'chop', 'combine', 'cook', 'cool', 'cover', 'cut', 'dice',
  'drain', 'fold', 'fry', 'grill', 'heat', 'knead', 'marinate', 'melt', 'mix', 'place', 'pour', 'preheat', 'reduce', 'remove',
  'roast', 'rub', 'saute', 'sauté', 'season', 'serve', 'simmer', 'slice', 'spread', 'sprinkle', 'stir', 'strain', 'toss',
  'transfer', 'whisk',
])

export const NOISE_LINES: ReadonlyArray<string> = ['print', 'print recipe', 'jump to recipe', 'skip to content']

export const LIMITS = {
  titleChars: 120,
  subHeadingWords: 6,
  ingredientWords: 12,
  edgeLines: 2,
  minReadableChars: 100,
} as const

export const VULGAR_FRACTIONS: Readonly<Record<string, number>> = {
  '½': 1 / 2,
  '⅓': 1 / 3,
  '⅔': 2 / 3,
  '¼': 1 / 4,
  '¾': 3 / 4,
  '⅕': 1 / 5,
  '⅖': 2 / 5,
  '⅗': 3 / 5,
  '⅘': 4 / 5,
  '⅙': 1 / 6,
  '⅚': 5 / 6,
  '⅛': 1 / 8,
  '⅜': 3 / 8,
  '⅝': 5 / 8,
  '⅞': 7 / 8,
}

export const FRACTION_CHARS = Object.keys(VULGAR_FRACTIONS).join('')
const MONTH = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?'
const WEEKDAY = '(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*,?\\s+'
const CLOCK = '\\d{1,2}:\\d{2}(?::\\d{2})?(?:\\s*[ap]m)?'
const DATE_TIME = [
  `\\d{1,2}/\\d{1,2}/\\d{2,4}(?:,?\\s+${CLOCK})?`,
  `\\d{4}-\\d{2}-\\d{2}(?:[ T]${CLOCK})?`,
  `(?:${WEEKDAY})?${MONTH}\\s+\\d{1,2},?\\s+\\d{4}(?:,?\\s+${CLOCK})?`,
].join('|')

export const PATTERNS = {
  numberedMarker: /^\d{1,2}[.)]\s+/,
  stepMarker: /^step\s+\d{1,2}(?:\s*[:.)]\s*|\s+|$)/i,
  bullet: /^(?:[•▪‣◦●■□·]\s*|[-*–—]\s+)/,
  quantityStart: new RegExp(`^(?:\\d|[${FRACTION_CHARS}])`),
  url: /^(?:https?:\/\/|www\.)\S+(?:\s+\d{1,3}\/\d{1,3})?$/i,
  printHeaderDate: new RegExp(`^(?:${DATE_TIME}|${CLOCK})$`, 'i'),
  printHeaderDatePrefix: new RegExp(`^(?:${DATE_TIME})\\s+(?=\\S)(?![ap]m$)`, 'i'),
  pageNumberAnywhere: /^page\s+\d{1,3}(?:\s+of\s+\d{1,3})?$/i,
  continuationMarker: /(?:\s*\(\s*(?:continued|cont(?:'d|\.)?)\s*\)|\s*[,\-–—:]\s*(?:continued|cont(?:'d|\.)?)|^(?:continued|cont(?:'d|\.)?))\s*$/i,
  pageNumberAtEdge: /^\d{1,3}(?:\s*(?:\/|of)\s*\d{1,3})?$/i,
  metadataSeparator: /\s*[|•]\s*/,
  allCaps: /^[^a-z]*[A-Z]{3,}[^a-z]*$/,
  sentenceEnd: /[.!?]$/,
  wrapBlockingEnd: /[.!?:]$/,
  lowercaseStart: /^\p{Ll}/u,
  timeUnitWords: /hours?|hrs?|minutes?|mins?|and|to/g,
  timeFiller: new RegExp(`[\\d\\s.,/&–${FRACTION_CHARS}-]|[hm](?![a-z])`, 'g'),
  timeToken: new RegExp(
    `(\\d+\\s+\\d/\\d|\\d+\\s*[${FRACTION_CHARS}]|[${FRACTION_CHARS}]|\\d/\\d|\\d*\\.?\\d+)\\s*(hours?|hrs?|h|minutes?|mins?|m)(?![a-z])`,
    'g',
  ),
  timeConnector: /^[\s,&]*(?:and)?[\s,&]*$/,
  plainNumber: new RegExp(`^[\\d\\s${FRACTION_CHARS}./–-]+$`),
} as const

export const HOUR_WORDS: ReadonlySet<string> = new Set(['h', 'hr', 'hrs', 'hour', 'hours'])
