import { useCallback, useEffect, useMemo, useState } from 'react'
import type { CategorySummaryView, RecipeSummaryView } from '../ipc/contract'
import { HeaderActions } from './addRecipe/HeaderActions'
import { useRecipeFlow } from './addRecipe/useRecipeFlow'
import { BookScreen } from './BookScreen'
import { CoverScreen } from './book/CoverScreen'
import { Desk } from './book/Desk'
import type { BookPage } from './book/bookPage'
import './book/book.css'
import { draftOfRecipe } from './recipePage/recipeDraft'
import { useRecipeView } from './recipePage/useRecipeView'
import { describeError } from './shared/describeError'

type Screen = { readonly kind: 'cover' } | { readonly kind: 'book'; readonly page: BookPage }

const CONTENTS_PAGE: BookPage = { kind: 'contents' }

export function App() {
  const [recipes, setRecipes] = useState<readonly RecipeSummaryView[]>([])
  const [categories, setCategories] = useState<readonly CategorySummaryView[] | null>(null)
  const [screen, setScreen] = useState<Screen>({ kind: 'cover' })
  const [errorText, setErrorText] = useState<string | null>(null)
  // Counts reloads of the book, so the open recipe is fetched again after a save changes it.
  const [loadCount, setLoadCount] = useState(0)

  const refresh = useCallback(async (): Promise<void> => {
    const [recipeResult, categoryResult] = await Promise.all([window.api.recipes.list(), window.api.categories.list()])
    if (recipeResult.ok) setRecipes(recipeResult.value)
    if (categoryResult.ok) setCategories(categoryResult.value)
    const failure = [recipeResult, categoryResult].find((result) => !result.ok)
    setErrorText(failure !== undefined && !failure.ok ? describeError(failure.error) : null)
    setLoadCount((count) => count + 1)
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const recipeFlow = useRecipeFlow({
    categories,
    onNavigate: (page) => setScreen({ kind: 'book', page }),
    onChanged: refresh,
    onError: setErrorText,
  })

  const showBook = (page: BookPage): void => {
    if (!recipeFlow.confirmLeave()) return
    recipeFlow.close()
    setErrorText(null)
    setScreen({ kind: 'book', page })
  }

  const openCover = (): void => {
    if (!recipeFlow.confirmLeave()) return
    recipeFlow.close()
    setErrorText(null)
    setScreen({ kind: 'cover' })
  }

  const currentPage = screen.kind === 'book' ? screen.page : CONTENTS_PAGE
  const addRecipe = (): void => recipeFlow.start(currentPage, currentPage.kind === 'section' ? currentPage.categoryId : null)
  // Kept loaded while the recipe is being edited too, so Discard and Save return to it without a reload flash.
  const openRecipeId = currentPage.kind === 'recipe' || currentPage.kind === 'editRecipe' ? currentPage.recipeId : null
  const openRecipe = useRecipeView(openRecipeId, loadCount, setErrorText)
  // One draft per loaded recipe, so its row keys stay the same when the first edit turns it into the flow's initial draft.
  const untouched = useMemo(() => (openRecipe === null ? null : draftOfRecipe(openRecipe)), [openRecipe])

  return (
    <Desk
      onOpenCover={openCover}
      errorText={errorText}
      actions={
        screen.kind === 'cover' ? null : (
          <HeaderActions
            page={screen.page}
            openRecipe={recipes.find((recipe) => recipe.id === openRecipeId)}
            untouched={untouched}
            recipeFlow={recipeFlow}
            onAddRecipe={addRecipe}
          />
        )
      }
    >
      {screen.kind === 'book' && categories !== null ? (
        <BookScreen categories={categories} recipes={recipes} page={screen.page} untouched={untouched} onNavigate={showBook} recipeFlow={recipeFlow} onChanged={refresh} onError={setErrorText} />
      ) : (
        <CoverScreen onOpen={() => showBook(CONTENTS_PAGE)} onAddRecipe={addRecipe} />
      )}
    </Desk>
  )
}
