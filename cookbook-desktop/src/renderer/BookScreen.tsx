import { useMemo } from 'react'
import type { CategoryId, RecipeId } from '../recipes'
import type { CategorySummaryView, RecipeSummaryView } from '../ipc/contract'
import { pagePosition } from './book/bookPage'
import type { BookPage } from './book/bookPage'
import { BookShell } from './book/BookShell'
import type { Spread } from './book/BookShell'
import { numberPages } from './book/pageNumbers'
import type { SideTab } from './book/SideTabs'
import { addRecipeSpread } from './addRecipe/addRecipeSpread'
import type { RecipeFlow } from './addRecipe/useRecipeFlow'
import { ContentsList } from './contents/ContentsList'
import { contentsSpread } from './contents/contentsSpread'
import { useSearch } from './contents/useSearch'
import type { EditDraft } from './recipePage/recipeDraft'
import { editableSpread, pendingRecipeSpread } from './recipePage/recipeSpread'
import { newSectionSpread } from './sections/newSectionSpread'
import { changeSectionPicture, createSection, removeSection } from './sections/sectionActions'
import { colorHex, firstFreeSwatch, tabLabel } from './sections/sectionLook'
import { sectionRemoval } from './sections/sectionRemoval'
import { sectionSpread } from './sections/sectionSpread'
import { useNewSectionDraft } from './sections/useNewSectionDraft'
import { choosePicture } from './shared/choosePicture'

interface BookScreenProps {
  readonly categories: readonly CategorySummaryView[]
  readonly recipes: readonly RecipeSummaryView[]
  readonly page: BookPage
  readonly onNavigate: (page: BookPage) => void
  readonly recipeFlow: RecipeFlow
  /** The open saved recipe as a draft, or null while it loads. */
  readonly untouched: EditDraft | null
  readonly onChanged: () => Promise<void>
  readonly onError: (text: string | null) => void
}

export function BookScreen({ categories, recipes, page, onNavigate, recipeFlow, untouched, onChanged, onError }: BookScreenProps) {
  const book = useMemo(() => numberPages(categories, recipes), [categories, recipes])
  const search = useSearch(onError)
  const sectionDraft = useNewSectionDraft()

  const openContents = () => onNavigate({ kind: 'contents' })
  const openSection = (categoryId: CategoryId) => onNavigate({ kind: 'section', categoryId })
  const openRecipePage = (recipeId: RecipeId) => onNavigate({ kind: 'recipe', recipeId })
  const openNewSection = () => {
    sectionDraft.start(firstFreeSwatch(categories.map((category) => category.color)))
    onError(null)
    onNavigate({ kind: 'newSection' })
  }

  const changePicture = async (categoryId: CategoryId): Promise<void> => {
    if (await changeSectionPicture(categoryId, onError)) await onChanged()
  }

  const removeAndClose = async (categoryId: CategoryId): Promise<void> => {
    if (!(await removeSection(categoryId, onError))) return
    onError(null)
    openContents()
    await onChanged()
  }

  const chooseDraftPicture = async (): Promise<void> => {
    const picture = await choosePicture(onError)
    if (picture !== null) sectionDraft.setPicture(picture)
  }

  const saveDraft = async (): Promise<void> => {
    if (sectionDraft.draft.name.trim() === '') {
      sectionDraft.markTried()
      return
    }
    const id = await createSection(sectionDraft.draft, onError)
    if (id === null) return
    onError(null)
    await onChanged()
    openSection(id)
  }

  const contents = contentsSpread({ book, search, onOpenSection: openSection, onOpenRecipe: openRecipePage, onAddRecipe: () => recipeFlow.start(page, null), onAddSection: openNewSection })

  const recipePageSpread = (recipeId: RecipeId): Spread => {
    const index = book.recipesInOrder.findIndex((entry) => entry.recipe.id === recipeId)
    const entry = book.recipesInOrder[index]
    if (entry === undefined) return contents
    const categoryName = categories.find((category) => category.id === entry.recipe.categoryId)?.name ?? ''
    if (untouched === null) return pendingRecipeSpread(categoryName, entry.page)
    const before = book.recipesInOrder[index - 1]
    const after = book.recipesInOrder[index + 1]
    const change = recipeFlow.beginEdit(recipeId, untouched, page)
    return editableSpread({
      editing: { draft: untouched, categories, tried: false, onChange: change, onChoosePicture: () => recipeFlow.choosePicture(change) },
      notice: null,
      page: entry.page,
      previous: before === undefined ? null : { label: before.recipe.title, onClick: () => openRecipePage(before.recipe.id) },
      next: after === undefined ? null : { label: after.recipe.title, onClick: () => openRecipePage(after.recipe.id) },
    })
  }

  const smallContents = <ContentsList book={book} onOpenSection={openSection} onOpenRecipe={openRecipePage} />
  const editedFirstPage = (current: BookPage): number =>
    (current.kind === 'editRecipe' ? book.recipesInOrder.find((entry) => entry.recipe.id === current.recipeId)?.page : undefined) ?? book.nextPage

  const spread = (): Spread => {
    switch (page.kind) {
      case 'contents':
        return contents
      case 'newSection':
        return newSectionSpread({
          draft: sectionDraft.draft,
          page: book.nextPage,
          onNameChange: sectionDraft.setName,
          onColorChange: sectionDraft.setColor,
          onChoosePicture: () => void chooseDraftPicture(),
          onRemovePicture: () => sectionDraft.setPicture(null),
          onCreate: () => void saveDraft(),
          onCancel: openContents,
        })
      case 'section': {
        const section = book.sections.find((candidate) => candidate.category.id === page.categoryId)
        if (section === undefined) return contents
        return sectionSpread({
          category: section.category,
          page: section.page,
          recipes: section.recipes,
          onOpenRecipe: openRecipePage,
          onAddRecipe: () => recipeFlow.start(page, section.category.id),
          onChangePicture: () => void changePicture(section.category.id),
          removal: sectionRemoval({
            sectionCount: categories.length,
            recipeCount: section.recipes.length,
            onRemove: () => void removeAndClose(section.category.id),
          }),
        })
      }
      case 'recipe':
        return recipePageSpread(page.recipeId)
      case 'addRecipe':
      case 'editRecipe':
        return recipeFlow.flow === null ? contents : addRecipeSpread({ flow: recipeFlow.flow, actions: recipeFlow, categories, contents: smallContents, page: editedFirstPage(page) })
    }
  }

  return <BookShell position={pagePosition(page, book)} tabs={tabsFor(page, categories, recipes, openContents, openSection)} spread={spread()} />
}

function tabsFor(
  page: BookPage,
  categories: readonly CategorySummaryView[],
  recipes: readonly RecipeSummaryView[],
  openContents: () => void,
  openSection: (id: CategoryId) => void,
): SideTab[] {
  const currentCategoryId = currentSectionId(page, recipes)
  return [
    { key: 'contents', label: 'Table of Contents', color: page.kind === 'contents' ? '#FFFFFF' : '#E9DCC0', current: page.kind === 'contents', onOpen: openContents },
    ...categories.map((category) => ({
      key: `section-${category.id}`,
      label: tabLabel(category.name),
      color: colorHex(category.color),
      current: category.id === currentCategoryId,
      onOpen: () => openSection(category.id),
    })),
  ]
}

function currentSectionId(page: BookPage, recipes: readonly RecipeSummaryView[]): CategoryId | null {
  if (page.kind === 'section') return page.categoryId
  if (page.kind === 'recipe' || page.kind === 'editRecipe') return recipes.find((recipe) => recipe.id === page.recipeId)?.categoryId ?? null
  return null
}
