const WINDOW_LINES = 10
const MAX_DISTINCT_IN_WINDOW = 2

function nonBlankLines(text: string): string[] {
  return text
    .split(/\r\n|\r|\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '')
}

/** Consecutive identical lines become one. */
export function collapseRepeatedLines(text: string): string {
  const kept: string[] = []
  let previous = ''
  for (const line of text.split(/\r\n|\r|\n/)) {
    const trimmed = line.trim()
    if (trimmed === '' || trimmed !== previous) kept.push(line)
    previous = trimmed
  }
  return kept.join('\n')
}

/** True when the model got stuck: its last 10 non-blank lines hold at most 2 distinct lines. Run on the raw output, before repeats collapse. */
export function isRepetitionLoop(text: string): boolean {
  const lines = nonBlankLines(text)
  if (lines.length < WINDOW_LINES) return false
  return new Set(lines.slice(-WINDOW_LINES)).size <= MAX_DISTINCT_IN_WINDOW
}
