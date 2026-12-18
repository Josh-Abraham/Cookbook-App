import { useCallback, useEffect, useState } from 'react'
import type { CategorySummaryView, RecipeSummaryView } from '../ipc/contract'
import { HeaderActions } from './addRecipe/HeaderActions'
import { useRecipeFlow } from './addRecipe/useRecipeFlow'
import { BookScreen } from './BookScreen'
import { CoverScreen } from './book/CoverScreen'
import { Desk } from './book/Desk'
import type { BookPage } from './book/bookPage'
import './book/book.css'
import { describeError } from './shared/describeError'

type Screen = { readonly kind: 'cover' } | { readonly kind: 'book'; readonly page: BookPage }

const CONTENTS_PAGE: BookPage = { kind: 'contents' }

export function App() {
  const [recipes, setRecipes] = useState<readonly RecipeSummaryView[]>([])
  const [categories, setCategories] = useState<readonly CategorySummaryView[] | null>(null)
  const [screen, setScreen] = useState<Screen>({ kind: 'cover' })
  const [errorText, setErrorText] = useState<string | null>(null)

  const refresh = useCallback(async (): Promise<void> => {
    const [recipeResult, categoryResult] = await Promise.all([window.api.recipes.list(), window.api.categories.list()])
    if (recipeResult.ok) setRecipes(recipeResult.value)
    if (categoryResult.ok) setCategories(categoryResult.value)
    const failure = [recipeResult, categoryResult].find((result) => !result.ok)
    setErrorText(failure !== undefined && !failure.ok ? describeError(failure.error) : null)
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
  const openRecipeId = currentPage.kind === 'recipe' ? currentPage.recipeId : null

  return (
    <Desk
      onOpenCover={openCover}
      errorText={errorText}
      actions={
        screen.kind === 'cover' ? null : (
          <HeaderActions
            page={screen.page}
            openRecipe={recipes.find((recipe) => recipe.id === openRecipeId)}
            recipeFlow={recipeFlow}
            onAddRecipe={addRecipe}
          />
        )
      }
    >
      {screen.kind === 'book' && categories !== null ? (
        <BookScreen categories={categories} recipes={recipes} page={screen.page} onNavigate={showBook} recipeFlow={recipeFlow} onChanged={refresh} onError={setErrorText} />
      ) : (
        <CoverScreen onOpen={() => showBook(CONTENTS_PAGE)} onAddRecipe={addRecipe} />
      )}
    </Desk>
  )
}
