/** Whether a section can be removed from its title page, and why not when it can't. */
export type SectionRemoval =
  | { readonly kind: 'allowed'; readonly onRemove: () => void }
  | { readonly kind: 'hasRecipes'; readonly count: number }
  | { readonly kind: 'lastSection' }

interface RemovalInput {
  readonly sectionCount: number
  readonly recipeCount: number
  readonly onRemove: () => void
}

/** Mirrors the main process rules, so the page only offers a removal that will succeed: never the last section, never one with recipes. */
export function sectionRemoval({ sectionCount, recipeCount, onRemove }: RemovalInput): SectionRemoval {
  if (sectionCount <= 1) return { kind: 'lastSection' }
  if (recipeCount > 0) return { kind: 'hasRecipes', count: recipeCount }
  return { kind: 'allowed', onRemove }
}
