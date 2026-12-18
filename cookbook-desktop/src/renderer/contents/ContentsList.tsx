import type { ReactNode } from 'react'
import type { CategoryId, RecipeId } from '../../recipes'
import type { CategorySummaryView, RecipeSummaryView } from '../../ipc/contract'
import type { NumberedBook } from '../book/pageNumbers'

interface ContentsListProps {
  readonly book: NumberedBook<CategorySummaryView, RecipeSummaryView>
  readonly onOpenSection: (id: CategoryId) => void
  readonly onOpenRecipe: (id: RecipeId) => void
  readonly children?: ReactNode
}

export function ContentsList({ book, onOpenSection, onOpenRecipe, children }: ContentsListProps) {
  return (
    <div>
      <h2 className="h contents-title">Contents</h2>
      <div className="ornament" aria-hidden="true">
        · ❦ ·
      </div>
      {book.sections.map(({ category, page, recipes }) => (
        <div key={category.id} className="contents-section">
          <button type="button" className="toc section-line" onClick={() => onOpenSection(category.id)}>
            <span>{category.name}</span>
            <span className="toc-dots" />
            <span>{page}</span>
          </button>
          {recipes.map((entry) => (
            <button key={entry.recipe.id} type="button" className="toc" onClick={() => onOpenRecipe(entry.recipe.id)}>
              <span>{entry.recipe.title}</span>
              <span className="toc-dots" />
              <span className="toc-page">{entry.page}</span>
            </button>
          ))}
        </div>
      ))}
      {children}
    </div>
  )
}
