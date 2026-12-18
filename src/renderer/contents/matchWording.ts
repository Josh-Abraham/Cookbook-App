import type { RecipeMatch } from '../../recipes'

/** Where a search hit matched, after the section name. */
export function describeMatch(sectionName: string, match: RecipeMatch): string {
  switch (match.kind) {
    case 'title':
      return sectionName
    case 'ingredient':
      return `${sectionName} · ingredient: ${match.text}`
    case 'method':
      return `${sectionName} · in the method`
    case 'notes':
      return `${sectionName} · in the notes`
  }
}

export function resultLabel(count: number): string {
  if (count === 0) return 'No recipes match'
  return count === 1 ? '1 recipe found' : `${count} recipes found`
}
