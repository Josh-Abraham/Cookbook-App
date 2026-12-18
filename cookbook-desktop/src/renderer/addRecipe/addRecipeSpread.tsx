import type { ReactNode } from 'react'
import type { CategorySummaryView } from '../../ipc/contract'
import type { Spread } from '../book/BookShell'
import { bookmarkSpread } from './bookmarkSpread'
import { chooseSpread } from './chooseSpread'
import { editableSpread } from '../recipePage/recipeSpread'
import { readingSpread } from './readingSpread'
import type { Flow, RecipeFlow } from './useRecipeFlow'

interface AddRecipeSpreadProps {
  readonly flow: Flow
  readonly actions: RecipeFlow
  readonly categories: readonly CategorySummaryView[]
  /** The small contents shown on the left while choosing and reading. */
  readonly contents: ReactNode
  /** The page number of the spread's left page. */
  readonly page: number
}

/** The pages for the step the person is on in adding or editing a recipe. */
export function addRecipeSpread({ flow, actions, categories, contents, page }: AddRecipeSpreadProps): Spread {
  switch (flow.step) {
    case 'choose':
      return chooseSpread({ contents, onChoose: actions.importFrom, onBlank: actions.startBlank, onBookmark: actions.showBookmark, onCancel: actions.discard })
    case 'bookmark':
      return bookmarkSpread({ contents, onBack: actions.showChoices })
    case 'reading':
      return readingSpread({ contents, source: flow.source })
    case 'edit':
      return editableSpread({
        editing: { draft: flow.draft, categories, tried: flow.tried, onChange: actions.changeDraft, onChoosePicture: () => actions.choosePicture(actions.changeDraft) },
        notice: flow.notice,
        page,
      })
  }
}
