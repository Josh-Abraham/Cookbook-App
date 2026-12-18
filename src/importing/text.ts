const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  deg: '°',
  frac12: '½',
  frac13: '⅓',
  frac14: '¼',
  frac23: '⅔',
  frac34: '¾',
  times: '×',
  eacute: 'é',
  egrave: 'è',
  agrave: 'à',
  ccedil: 'ç',
  ntilde: 'ñ',
  uuml: 'ü',
}

function decodeEntity(match: string, body: string): string {
  if (body.startsWith('#')) {
    const isHex = body[1] === 'x' || body[1] === 'X'
    const codePoint = Number.parseInt(body.slice(isHex ? 2 : 1), isHex ? 16 : 10)
    return Number.isInteger(codePoint) && codePoint > 0 && codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : match
  }
  return NAMED_ENTITIES[body] ?? match
}

function stripAndDecode(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&(#[xX]?[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);/g, decodeEntity)
}

/** Runs of whitespace become one space; the ends are trimmed. */
export function collapseWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

/** One line of display text: tags stripped, entities decoded, whitespace collapsed. */
export function plainText(html: string): string {
  return collapseWhitespace(stripAndDecode(html))
}

/** Display rows from a possibly multi-line value; empty rows are dropped. */
export function textRows(html: string): string[] {
  return stripAndDecode(html)
    .split(/\r?\n/)
    .map(collapseWhitespace)
    .filter((row) => row !== '')
}

/**
 * An ingredient row as one line, cleaned of two habits of recipe sites: a stray space before a comma ("garlic , smashed"),
 * and a note wrapped in brackets twice ("((for garnish))") because the site brackets a note that already has its own.
 */
export function ingredientText(row: string): string {
  return row.replace(/\s+,/g, ',').replace(/\(\(\s*([^()]*?)\s*\)\)/g, '($1)')
}
