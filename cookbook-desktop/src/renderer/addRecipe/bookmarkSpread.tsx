import type { ReactNode } from 'react'
import type { Spread } from '../book/BookShell'
import { BookmarkSteps } from './BookmarkSteps'
import './addRecipe.css'

interface BookmarkSpreadProps {
  readonly contents: ReactNode
  readonly onBack: () => void
}

export function bookmarkSpread({ contents, onBack }: BookmarkSpreadProps): Spread {
  return {
    left: { header: 'Contents', pageLabel: 'i', body: contents },
    right: { header: 'The Cookbook bookmark', pageLabel: 'ii', body: <BookmarkSteps onBack={onBack} /> },
  }
}
