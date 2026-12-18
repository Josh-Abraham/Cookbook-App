import type { ReactNode } from 'react'
import type { RecipeView } from '../../ipc/contract'
import type { FooterLink, Spread } from '../book/BookShell'
import { recipeMeta } from '../shared/recipeMeta'
import { EditableBlock } from './EditableBlock'
import type { EditingContext } from './EditableBlock'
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
  readonly onAddNote: () => void
}

/** The pages shown while a recipe is still being fetched. */
export function pendingRecipeSpread(categoryName: string, page: number): Spread {
  const waiting = <p className="section-empty">Opening the recipe…</p>
  return {
    left: { header: categoryName, pageLabel: String(page), body: waiting },
    right: { header: '', pageLabel: String(page + 1), body: null },
  }
}

function pageOf(blocks: readonly Block[], renderBlock: (block: Block, index: number) => ReactNode, overlay: ReactNode = null) {
  return (
    <div className="recipe-page">
      {blocks.map(renderBlock)}
      {overlay}
    </div>
  )
}

/** A recipe's two pages, laid out by the recipe's saved layout. */
export function recipeSpread({ recipe, categoryName, page, previous, next, onAddNote }: RecipeSpreadProps): Spread {
  const layout = LAYOUTS[recipe.layout]
  const content: BlockContent = {
    title: recipe.title,
    meta: recipeMeta(recipe),
    ingredients: recipe.ingredients,
    steps: recipe.instructions,
    notes: recipe.notes.trim(),
    imageUrl: recipe.imageUrl,
  }
  const render = (block: Block, index: number) => <RecipeBlock key={index} block={block} content={content} noteStyle={layout.notes} onAddNote={onAddNote} />
  return {
    left: { header: categoryName, pageLabel: String(page), body: pageOf(layout.left, render), link: previous },
    right: { header: '', pageLabel: String(page + 1), body: pageOf(layout.right, render), link: next },
  }
}

interface EditingSpreadProps {
  readonly editing: EditingContext
  /** Shown as a sticky note over the left page. */
  readonly notice: string | null
  readonly page: number
}

/** The same two pages with every block editable, laid out by the draft's layout; no footer links, so a page turn can't leave the draft behind. */
export function editingSpread({ editing, notice, page }: EditingSpreadProps): Spread {
  const layout = LAYOUTS[editing.draft.layout]
  const categoryName = editing.categories.find((category) => category.id === editing.draft.categoryId)?.name ?? ''
  const stickyNote =
    notice === null ? null : (
      <div role="note" className="import-notice">
        {notice}
      </div>
    )
  const render = (block: Block, index: number) => <EditableBlock key={index} block={block} noteStyle={layout.notes} editing={editing} />
  return {
    left: { header: categoryName, pageLabel: String(page), body: pageOf(layout.left, render, stickyNote) },
    right: { header: '', pageLabel: String(page + 1), body: pageOf(layout.right, render) },
  }
}
