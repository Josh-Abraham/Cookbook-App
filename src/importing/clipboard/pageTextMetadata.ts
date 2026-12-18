import { collapseWhitespace } from '../text'
import { extractMetadata } from '../text/recipeMetadata'

/** The total time and yield a page's visible text states, by the same rules as pasted recipe text; "" for each it does not state. */
export function metadataOfPageText(pageText: string): { readonly totalTime: string; readonly yield: string } {
  const lines = pageText
    .split(/\r?\n/)
    .map(collapseWhitespace)
    .filter((line) => line !== '')
  const { totalTime, yield: yieldText } = extractMetadata(lines)
  return { totalTime, yield: yieldText }
}
