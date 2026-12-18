const CIRCLED_NUMBER = /\\textcircled\{([^{}]*)\}/g
const FRACTION = /\\frac\{([^{}]*)\}\{([^{}]*)\}/g
const DEGREE = /\^\{?\\circ\}?/g
const MATH_NEEDING_UNWRAP = /\$([^$\n]*[\\^_][^$\n]*)\$/g
const LATEX_COMMAND = /\\[A-Za-z]+/g
const TABLE_SEPARATOR_ROW = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/
const CODE_FENCE_LINE = /^\s*```[\w-]*\s*$/
const LINE_BREAK_TAG = /<br\s*\/?>/gi
const KNOWN_TAG = /<\/?(?:p|div|span|b|i|u|sup|sub|strong|em)(?:\s[^<>]*)?>/gi

function latexSymbols(text: string): string {
  return text.replace(CIRCLED_NUMBER, '$1.').replace(FRACTION, '$1/$2').replace(DEGREE, '°')
}

function plainMath(math: string): string {
  return latexSymbols(math).replace(LATEX_COMMAND, '').replace(/[{}]/g, '')
}

function withoutBlockMarkup(text: string): string {
  return text
    .split('\n')
    .filter((line) => !CODE_FENCE_LINE.test(line))
    .filter((line) => !TABLE_SEPARATOR_ROW.test(line))
    .map((line) => line.replace(/\|/g, ' '))
    .join('\n')
}

/** Turns the model's markdown-and-LaTeX flavoured text into plain recipe text; "$2 and $3" and "<30 min" survive as written. */
export function normalizeModelText(raw: string): string {
  const unified = raw.replace(/\r\n|\r/g, '\n')
  const symbols = latexSymbols(unified.replace(MATH_NEEDING_UNWRAP, (_match, math: string) => plainMath(math)))
  const unmarked = withoutBlockMarkup(symbols).replace(/\*|__/g, '').replace(LINE_BREAK_TAG, '\n').replace(KNOWN_TAG, '')
  return unmarked.trim()
}
