interface TimedRecipe {
  readonly totalTime: string
  readonly yield: string
}

/** The time and yield of a recipe in one line, skipping what is blank. */
export function recipeMeta(recipe: TimedRecipe): string {
  return [recipe.totalTime, recipe.yield].filter((part) => part !== '').join(' · ')
}
