import type { RecipeSummaryView } from '../../ipc/contract'
import type { BookPage } from '../book/bookPage'
import type { EditDraft } from '../recipePage/recipeDraft'
import { LayoutMenu } from './LayoutMenu'
import type { RecipeFlow } from './useRecipeFlow'

interface HeaderActionsProps {
  readonly page: BookPage
  /** The recipe on show when the page is a recipe spread. */
  readonly openRecipe: RecipeSummaryView | undefined
  /** The open recipe as saved, once loaded; picking a layout from it starts editing. */
  readonly untouched: EditDraft | null
  readonly recipeFlow: RecipeFlow
  readonly onAddRecipe: () => void
}

const GHOST = 'btn ghost'

/** The desk header's buttons: Discard, Layout and Save while editing, none in the earlier steps of adding, else the recipe's Layout and Delete and "+ Add a recipe". */
export function HeaderActions({ page, openRecipe, untouched, recipeFlow, onAddRecipe }: HeaderActionsProps) {
  const { flow, savedTo } = recipeFlow
  if (flow?.step === 'edit') {
    return (
      <>
        <button type="button" className={GHOST} onClick={recipeFlow.discard}>
          Discard
        </button>
        <LayoutMenu layout={flow.draft.layout} onPick={(layout) => recipeFlow.changeDraft((draft) => ({ ...draft, layout }))} />
        <button type="button" className="btn" onClick={recipeFlow.save}>
          Save
        </button>
      </>
    )
  }
  if (flow !== null) return null
  return (
    <>
      {savedTo === null ? null : (
        <span role="status" className="desk-saved">
          Saved to {savedTo}
        </span>
      )}
      {openRecipe === undefined ? null : (
        <>
          {untouched === null ? null : (
            <LayoutMenu
              layout={untouched.layout}
              onPick={(layout) => recipeFlow.beginEdit(openRecipe.id, untouched, page)((draft) => ({ ...draft, layout }))}
            />
          )}
          <button type="button" className={GHOST} onClick={() => recipeFlow.removeRecipe(openRecipe)}>
            Delete
          </button>
        </>
      )}
      <button type="button" className="btn" onClick={onAddRecipe}>
        + Add a recipe
      </button>
    </>
  )
}
