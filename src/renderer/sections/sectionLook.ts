import type { SectionColor } from '../../recipes'

export interface Swatch {
  readonly name: SectionColor
  readonly label: string
  readonly hex: string
}

export const SWATCHES: readonly Swatch[] = [
  { name: 'sage', label: 'Sage', hex: '#C9D6B8' },
  { name: 'wheat', label: 'Wheat', hex: '#E3CB9E' },
  { name: 'rose', label: 'Rose', hex: '#DDB9B0' },
  { name: 'sky', label: 'Sky', hex: '#B5C8D3' },
  { name: 'lavender', label: 'Lavender', hex: '#CDBCD4' },
  { name: 'mint', label: 'Mint', hex: '#AFD1C8' },
  { name: 'apricot', label: 'Apricot', hex: '#EBC3A0' },
  { name: 'stone', label: 'Stone', hex: '#C9C3B0' },
]

const FALLBACK_HEX = '#C9C3B0'
const LONGEST_WHOLE_TAB_LABEL = 11

export function colorHex(color: SectionColor): string {
  return SWATCHES.find((swatch) => swatch.name === color)?.hex ?? FALLBACK_HEX
}

/** The first swatch no section uses yet, or the first swatch when all are taken. */
export function firstFreeSwatch(used: readonly SectionColor[]): SectionColor {
  const free = SWATCHES.find((swatch) => !used.includes(swatch.name)) ?? SWATCHES[0]
  return free?.name ?? 'sage'
}

/** A tab shows the whole name when it is short, else its first word. */
export function tabLabel(name: string): string {
  if (name.length <= LONGEST_WHOLE_TAB_LABEL) return name
  return name.split(/[\s&]+/)[0] ?? name
}

export function recipeCountLabel(count: number): string {
  return count === 1 ? '1 recipe' : `${count} recipes`
}
