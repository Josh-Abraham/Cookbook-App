import type { ReactNode } from 'react'
import type { Spread } from '../book/BookShell'
import type { ReadingSource } from './importReading'
import './addRecipe.css'

interface ChooseSpreadProps {
  readonly contents: ReactNode
  readonly onChoose: (source: ReadingSource) => void
  readonly onBlank: () => void
  readonly onBookmark: () => void
  readonly onCancel: () => void
}

interface SourceCard {
  readonly source: ReadingSource
  readonly title: string
  readonly about: string
  readonly tilt: number
}

const CARDS: readonly SourceCard[] = [
  { source: 'pdf', title: 'A PDF', about: 'A saved or scanned recipe, up to 30 pages.', tilt: -0.6 },
  { source: 'photos', title: 'Photos of a card or page', about: 'Printed or handwritten, up to 10 photos.', tilt: 0.5 },
  { source: 'paste', title: 'Paste', about: 'Copied text, or a web page sent with the Cookbook bookmark.', tilt: -0.3 },
]

/** Where is the recipe now: three index cards on the right, the contents on the left. */
export function chooseSpread({ contents, onChoose, onBlank, onBookmark, onCancel }: ChooseSpreadProps): Spread {
  return {
    left: { header: 'Contents', pageLabel: 'i', body: contents },
    right: {
      header: 'A new recipe',
      pageLabel: 'ii',
      body: (
        <div className="add-page">
          <h2 className="h add-title">Add a recipe</h2>
          <p className="add-lead">Where is the recipe now?</p>
          {CARDS.map((card) => (
            <button key={card.source} type="button" className="card" style={{ transform: `rotate(${card.tilt}deg)` }} onClick={() => onChoose(card.source)}>
              <span className="h card-title">{card.title}</span>
              <span className="card-about">{card.about}</span>
            </button>
          ))}
          <div className="add-links">
            <button type="button" className="add" onClick={onBookmark}>
              Set up the Cookbook bookmark
            </button>
            <button type="button" className="add" onClick={onBlank}>
              Start a blank recipe
            </button>
            <button type="button" className="add" onClick={onCancel}>
              Never mind
            </button>
          </div>
        </div>
      ),
    },
  }
}
