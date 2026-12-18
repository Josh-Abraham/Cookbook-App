import type { ReactNode } from 'react'
import type { Spread } from '../book/BookShell'
import { readingWording } from './importReading'
import type { ReadingSource } from './importReading'
import './addRecipe.css'

interface ReadingSpreadProps {
  readonly contents: ReactNode
  readonly source: ReadingSource
}

/** Shown while an import runs. The reader reports no progress and cannot be stopped, so the bar is indeterminate and there is no Cancel. */
export function readingSpread({ contents, source }: ReadingSpreadProps): Spread {
  const wording = readingWording(source)
  return {
    left: { header: 'Contents', pageLabel: 'i', body: contents },
    right: {
      header: 'A new recipe',
      pageLabel: 'ii',
      body: (
        <div className="add-page reading">
          <h2 className="h reading-title">{wording.title}</h2>
          <p className="reading-step" role="status">
            {wording.step}
          </p>
          <div className="progress" role="progressbar" aria-label="Reading progress">
            <div className="progress-bar" />
          </div>
          {wording.slow ? <p className="reading-slow">Handwriting can take up to a minute a page.</p> : null}
        </div>
      ),
    },
  }
}
