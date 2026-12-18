import type { RecipeView } from '../../ipc/contract'
import type { FooterLink, Spread } from '../book/BookShell'
import { recipeMeta } from '../shared/recipeMeta'
import { LAYOUTS } from './layouts'
import type { Block } from './layouts'
import { RecipeBlock } from './RecipeBlock'
import type { BlockContent } from './RecipeBlock'
import './recipePage.css'

interface RecipeSpreadProps {
  readonly recipe: RecipeView
  readonly categoryName: string
  readonly page: number
  readonly previous: FooterLink | null
  readonly next: FooterLink | null
}

/** The pages shown while a recipe is still being fetched. */
export function pendingRecipeSpread(categoryName: string, page: number): Spread {
  const waiting = <p className="section-empty">Opening the recipe…</p>
  return {
    left: { header: categoryName, pageLabel: String(page), body: waiting },
    right: { header: '', pageLabel: String(page + 1), body: null },
  }
}

/** A recipe's two pages, laid out by the recipe's saved layout. */
export function recipeSpread({ recipe, categoryName, page, previous, next }: RecipeSpreadProps): Spread {
  const layout = LAYOUTS[recipe.layout]
  const content: BlockContent = {
    title: recipe.title,
    categoryName,
    meta: recipeMeta(recipe),
    ingredients: recipe.ingredients,
    steps: recipe.instructions,
    notes: recipe.notes.trim(),
    imageUrl: recipe.imageUrl,
  }
  const pageOf = (blocks: readonly Block[]) => (
    <div className="recipe-page">
      {blocks.map((block, index) => (
        <RecipeBlock key={index} block={block} content={content} noteStyle={layout.notes} />
      ))}
    </div>
  )
  return {
    left: { header: categoryName, pageLabel: String(page), body: pageOf(layout.left), link: previous },
    right: { header: recipe.title, pageLabel: String(page + 1), body: pageOf(layout.right), link: next },
  }
}
