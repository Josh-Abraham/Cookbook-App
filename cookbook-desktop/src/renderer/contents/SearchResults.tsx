import type { CategoryId, RecipeId } from '../../recipes'
import type { RecipeSearchHitView } from '../../ipc/contract'
import { describeMatch, resultLabel } from './matchWording'

export interface SearchResultsProps {
  readonly hits: readonly RecipeSearchHitView[] | null
  readonly sectionNames: ReadonlyMap<CategoryId, string>
  readonly pages: ReadonlyMap<RecipeId, number>
  readonly onOpenRecipe: (id: RecipeId) => void
  readonly onClear: () => void
}

export function SearchResults({ hits, sectionNames, pages, onOpenRecipe, onClear }: SearchResultsProps) {
  return (
    <div>
      <div role="status" className="cap result-label">
        {hits === null ? 'Searching…' : resultLabel(hits.length)}
      </div>
      {(hits ?? []).map(({ recipe, match }) => (
        <div key={recipe.id} className="result-row">
          <button type="button" className="toc" onClick={() => onOpenRecipe(recipe.id)}>
            <span>{recipe.title}</span>
            <span className="toc-dots" />
            <span className="toc-page">{pages.get(recipe.id) ?? ''}</span>
          </button>
          <div className="result-why">{describeMatch(sectionNames.get(recipe.categoryId) ?? '', match)}</div>
        </div>
      ))}
      <button type="button" className="add" onClick={onClear}>
        Clear the search
      </button>
    </div>
  )
}
