import type { CategorySummaryView } from '../../ipc/contract'
import type { Spread } from '../book/BookShell'
import { EditLeftPage } from './EditLeftPage'
import { EditRightPage } from './EditRightPage'
import type { EditDraft } from './recipeDraft'
import './addRecipe.css'

interface EditSpreadProps {
  readonly draft: EditDraft
  readonly notice: string | null
  readonly tried: boolean
  readonly categories: readonly CategorySummaryView[]
  readonly page: number
  readonly onChange: (update: (draft: EditDraft) => EditDraft) => void
  readonly onChoosePicture: () => void
}

/** Check and fix a recipe: its details and picture on the left, ingredients and method on the right. */
export function editSpread({ draft, notice, tried, categories, page, onChange, onChoosePicture }: EditSpreadProps): Spread {
  const categoryName = categories.find((category) => category.id === draft.categoryId)?.name ?? ''
  return {
    left: {
      header: categoryName,
      pageLabel: String(page),
      body: <EditLeftPage draft={draft} categories={categories} tried={tried} onChange={onChange} onChoosePicture={onChoosePicture} />,
    },
    right: { header: 'Check and fix', pageLabel: String(page + 1), body: <EditRightPage draft={draft} notice={notice} onChange={onChange} /> },
  }
}
