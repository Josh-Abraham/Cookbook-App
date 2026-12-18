import type { RecipeLayout } from '../../recipes'
import type { Spread } from '../book/BookShell'
import { LAYOUTS, LAYOUT_LIST } from '../recipePage/layouts'
import { LayoutSketch } from './LayoutSketch'
import './addRecipe.css'

interface LayoutSpreadProps {
  readonly title: string
  readonly layout: RecipeLayout
  readonly categoryName: string
  readonly page: number
  readonly onPick: (layout: RecipeLayout) => void
}

/** The layout picker: thumbnails of the 7 layouts on the left, a large labelled preview of the chosen one on the right. */
export function layoutSpread({ title, layout, categoryName, page, onPick }: LayoutSpreadProps): Spread {
  const chosen = LAYOUTS[layout]
  return {
    left: {
      header: categoryName,
      pageLabel: String(page),
      body: (
        <div className="add-page layout-picker">
          <h2 className="h add-title">Choose a page layout</h2>
          <p className="add-lead">{title === '' ? 'Every recipe gets its own two-page spread.' : `Every recipe gets its own two-page spread. How should ${title} sit on it?`}</p>
          <div className="thumbs">
            {LAYOUT_LIST.map((option) => (
              <button key={option.id} type="button" className="thumb" aria-pressed={option.id === layout} onClick={() => onPick(option.id)}>
                <LayoutSketch layout={option} size="small" />
                <span>{option.name}</span>
              </button>
            ))}
          </div>
        </div>
      ),
    },
    right: {
      header: 'Page layout',
      pageLabel: String(page + 1),
      body: (
        <div className="add-page layout-detail">
          <h2 className="h layout-name">{chosen.name}</h2>
          <p className="layout-about">{chosen.about}</p>
          <LayoutSketch layout={chosen} size="large" />
          <p className="layout-source">Seen in: {chosen.source}</p>
          <p className="layout-later">You can change the layout of any recipe later.</p>
        </div>
      ),
    },
  }
}
