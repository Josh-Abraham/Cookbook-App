import type { ReactNode } from 'react'
import type { FooterLink, Spread } from '../book/BookShell'
import { EditableBlock } from './EditableBlock'
import type { EditingContext } from './EditableBlock'
import { LAYOUTS } from './layouts'
import type { Block } from './layouts'
import './recipePage.css'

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

interface EditableSpreadProps {
  readonly editing: EditingContext
  /** Shown as a sticky note over the left page. */
  readonly notice: string | null
  readonly page: number
  /** Footer links, offered only while the draft is untouched, so a page turn can't leave changes behind. */
  readonly previous?: FooterLink | null
  readonly next?: FooterLink | null
}

/**
 * A recipe's two pages with every block editable, laid out by the draft's layout. A saved recipe is drawn this way
 * untouched too, so its first edit changes no component and the field being typed in keeps its focus.
 */
export function editableSpread({ editing, notice, page, previous = null, next = null }: EditableSpreadProps): Spread {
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
    left: { header: categoryName, pageLabel: String(page), body: pageOf(layout.left, render, stickyNote), link: previous },
    right: { header: '', pageLabel: String(page + 1), body: pageOf(layout.right, render), link: next },
  }
}
