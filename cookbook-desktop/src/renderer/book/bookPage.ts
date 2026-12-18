import type { CategoryId, RecipeId } from '../../recipes'
import type { NumberedBook } from './pageNumbers'

export type BookPage =
  | { readonly kind: 'contents' }
  | { readonly kind: 'section'; readonly categoryId: CategoryId }
  | { readonly kind: 'newSection' }
  | { readonly kind: 'recipe'; readonly recipeId: RecipeId }
  | { readonly kind: 'addRecipe' }
  | { readonly kind: 'editRecipe'; readonly recipeId: RecipeId }

interface PositionedSection {
  readonly id: CategoryId
}

interface PositionedRecipe {
  readonly id: RecipeId
}

const CONTENTS_POSITION = 0

/** Where a page sits in the book, so a move to a larger number turns forward; the new-section and add-recipe pages sit just before the page it will become. */
export function pagePosition(page: BookPage, book: NumberedBook<PositionedSection, PositionedRecipe>): number {
  switch (page.kind) {
    case 'contents':
      return CONTENTS_POSITION
    case 'newSection':
    case 'addRecipe':
      return book.nextPage - 0.5
    case 'section':
      return book.sections.find((section) => section.category.id === page.categoryId)?.page ?? CONTENTS_POSITION
    case 'recipe':
    case 'editRecipe':
      return book.recipesInOrder.find((entry) => entry.recipe.id === page.recipeId)?.page ?? CONTENTS_POSITION
  }
}
