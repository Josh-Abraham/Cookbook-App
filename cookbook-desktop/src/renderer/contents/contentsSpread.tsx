import type { CategoryId, RecipeId } from '../../recipes'
import type { CategorySummaryView, RecipeSummaryView } from '../../ipc/contract'
import type { Spread } from '../book/BookShell'
import type { NumberedBook } from '../book/pageNumbers'
import { ContentsList } from './ContentsList'
import './contents.css'
import { SearchResults } from './SearchResults'
import { SectionTiles } from './SectionTiles'
import type { Search } from './useSearch'

interface ContentsSpreadProps {
  readonly book: NumberedBook<CategorySummaryView, RecipeSummaryView>
  readonly search: Search
  readonly onOpenSection: (id: CategoryId) => void
  readonly onOpenRecipe: (id: RecipeId) => void
  readonly onAddRecipe: () => void
  readonly onAddSection: () => void
}

/** The Table of Contents: search and section tiles on the left, every section and recipe with its page on the right. */
export function contentsSpread(props: ContentsSpreadProps): Spread {
  const { book, search, onOpenSection, onOpenRecipe, onAddRecipe, onAddSection } = props
  const categories = book.sections.map((section) => section.category)
  const sectionNames = new Map(categories.map((category) => [category.id, category.name]))
  const pages = new Map(book.recipesInOrder.map((entry) => [entry.recipe.id, entry.page]))
  return {
    left: {
      header: 'Find a recipe',
      pageLabel: 'i',
      body: (
        <div className="find">
          <div className="search-box">
            <svg className="search-icon" aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#8A7660" strokeWidth="2">
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-4-4" />
            </svg>
            <input
              className="search"
              type="search"
              aria-label="Search the cookbook"
              placeholder="Search recipes, ingredients, notes"
              value={search.query}
              onChange={(event) => search.setQuery(event.target.value)}
            />
          </div>
          {search.searching ? (
            <SearchResults hits={search.hits} sectionNames={sectionNames} pages={pages} onOpenRecipe={onOpenRecipe} onClear={search.clear} />
          ) : (
            <SectionTiles categories={categories} onOpenSection={onOpenSection} onAddSection={onAddSection} />
          )}
        </div>
      ),
    },
    right: {
      header: 'Contents',
      pageLabel: 'ii',
      body: (
        <ContentsList book={book} onOpenSection={onOpenSection} onOpenRecipe={onOpenRecipe}>
          <div className="contents-links">
            <button type="button" className="add" onClick={onAddRecipe}>
              + Add a recipe
            </button>
            <button type="button" className="add" onClick={onAddSection}>
              + Add a section
            </button>
          </div>
        </ContentsList>
      ),
    },
  }
}
