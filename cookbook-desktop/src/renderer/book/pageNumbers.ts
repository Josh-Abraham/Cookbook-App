import type { CategoryId, RecipeId } from '../../recipes'

const FIRST_SECTION_PAGE = 3

interface NumberedSectionSource {
  readonly id: CategoryId
}

interface NumberedRecipeSource {
  readonly id: RecipeId
  readonly categoryId: CategoryId
}

export interface NumberedRecipe<Recipe> {
  readonly recipe: Recipe
  readonly page: number
}

export interface NumberedSection<Section, Recipe> {
  readonly category: Section
  readonly page: number
  readonly recipes: readonly NumberedRecipe<Recipe>[]
}

export interface NumberedBook<Section, Recipe> {
  readonly sections: readonly NumberedSection<Section, Recipe>[]
  readonly recipesInOrder: readonly NumberedRecipe<Recipe>[]
  readonly nextPage: number
}

/** Pages follow the contents order from page 3: a section takes one page and each recipe two. */
export function numberPages<Section extends NumberedSectionSource, Recipe extends NumberedRecipeSource>(
  categories: readonly Section[],
  recipes: readonly Recipe[],
): NumberedBook<Section, Recipe> {
  let page = FIRST_SECTION_PAGE
  const sections = categories.map((category) => {
    const sectionPage = page
    const numbered = recipes
      .filter((recipe) => recipe.categoryId === category.id)
      .map((recipe) => {
        page += 2
        return { recipe, page: page - 1 }
      })
    page += 1
    return { category, page: sectionPage, recipes: numbered }
  })
  return { sections, recipesInOrder: sections.flatMap((section) => section.recipes), nextPage: page }
}
