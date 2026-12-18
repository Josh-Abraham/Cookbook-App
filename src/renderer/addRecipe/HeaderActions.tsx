import type { RecipeSummaryView } from '../../ipc/contract'
import type { BookPage } from '../book/bookPage'
import type { RecipeFlow } from './useRecipeFlow'

interface HeaderActionsProps {
  readonly page: BookPage
  /** The recipe on show when the page is a recipe spread. */
  readonly openRecipe: RecipeSummaryView | undefined
  readonly recipeFlow: RecipeFlow
  readonly onAddRecipe: () => void
}

const GHOST = 'btn ghost'

/** The desk header's buttons: the steps of adding or editing while a recipe is open for it, else the recipe's own actions and "+ Add a recipe". */
export function HeaderActions({ page, openRecipe, recipeFlow, onAddRecipe }: HeaderActionsProps) {
  const { flow, savedTo } = recipeFlow
  if (flow?.step === 'edit') {
    return (
      <>
        <button type="button" className={GHOST} onClick={recipeFlow.discard}>
          Discard
        </button>
        <button type="button" className="btn" onClick={recipeFlow.toLayout}>
          Next: page layout ›
        </button>
      </>
    )
  }
  if (flow?.step === 'layout') {
    return (
      <>
        <button type="button" className={GHOST} onClick={recipeFlow.backToEdit}>
          ‹ Back to editing
        </button>
        <button type="button" className="btn" onClick={recipeFlow.save}>
          Save to cookbook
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
          <button type="button" className={GHOST} onClick={() => recipeFlow.editRecipe(openRecipe.id, page)}>
            Edit
          </button>
          <button type="button" className={GHOST} onClick={() => recipeFlow.changeLayout(openRecipe.id, page)}>
            Change layout
          </button>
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
