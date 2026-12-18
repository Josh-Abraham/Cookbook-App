import { useRef, useState } from 'react'
import type { CategoryId, RecipeId } from '../../recipes'
import type { CategorySummaryView, RecipeSummaryView } from '../../ipc/contract'
import type { BookPage } from '../book/bookPage'
import { choosePicture } from '../shared/choosePicture'
import { describeError } from '../shared/describeError'
import { createInputOf, updateInputOf } from './draftSave'
import { readRecipe } from './importReading'
import type { ReadingSource } from './importReading'
import { blankDraft, draftOfImport, draftOfRecipe, titleMissing } from './recipeDraft'
import type { EditDraft } from './recipeDraft'

interface FlowOrigin {
  readonly origin: BookPage
}

/** Where the person is in adding or editing a recipe; every step remembers the page to go back to. */
export type Flow =
  | (FlowOrigin & { readonly step: 'choose' | 'bookmark'; readonly categoryId: CategoryId })
  | (FlowOrigin & { readonly step: 'reading'; readonly categoryId: CategoryId; readonly source: ReadingSource })
  | (FlowOrigin & {
      readonly step: 'edit' | 'layout'
      readonly recipeId: RecipeId | null
      readonly draft: EditDraft
      readonly notice: string | null
      /** Set once "Next" was tried, so a missing name can be explained. */
      readonly tried: boolean
    })

export interface RecipeFlow {
  readonly flow: Flow | null
  /** The section a recipe was just saved to, shown in the header. */
  readonly savedTo: string | null
  readonly start: (origin: BookPage, preselect: CategoryId | null) => void
  readonly close: () => void
  readonly discard: () => void
  readonly showBookmark: () => void
  readonly showChoices: () => void
  readonly importFrom: (source: ReadingSource) => void
  readonly startBlank: () => void
  readonly changeDraft: (update: (draft: EditDraft) => EditDraft) => void
  readonly choosePicture: () => void
  readonly toLayout: () => void
  readonly backToEdit: () => void
  readonly save: () => void
  readonly editRecipe: (id: RecipeId, origin: BookPage) => void
  readonly changeLayout: (id: RecipeId, origin: BookPage) => void
  readonly removeRecipe: (recipe: RecipeSummaryView) => void
}

interface RecipeFlowOptions {
  readonly categories: readonly CategorySummaryView[] | null
  readonly onNavigate: (page: BookPage) => void
  readonly onChanged: () => Promise<void>
  readonly onError: (text: string | null) => void
}

const NO_SECTIONS_TEXT = 'Add a section first, then add the recipe to it.'

/** The add, edit, layout and delete flow for recipes, kept above the pages so the header and both pages share it. */
export function useRecipeFlow({ categories, onNavigate, onChanged, onError }: RecipeFlowOptions): RecipeFlow {
  const [flow, setFlow] = useState<Flow | null>(null)
  const [savedTo, setSavedTo] = useState<string | null>(null)
  const ticket = useRef(0)
  const saving = useRef(false)

  /** Ends the flow; an import still running is ignored when it comes back. */
  const close = (): void => {
    ticket.current += 1
    setFlow(null)
    setSavedTo(null)
  }

  const leave = (origin: BookPage): void => {
    close()
    onError(null)
    onNavigate(origin)
  }

  const open = (next: Flow, page: BookPage): void => {
    close()
    onError(null)
    setFlow(next)
    onNavigate(page)
  }

  const start = (origin: BookPage, preselect: CategoryId | null): void => {
    const categoryId = preselect ?? categories?.[0]?.id
    if (categoryId === undefined) {
      onError(NO_SECTIONS_TEXT)
      return
    }
    open({ step: 'choose', origin, categoryId }, { kind: 'addRecipe' })
  }

  const importFrom = (source: ReadingSource): void => {
    if (flow?.step !== 'choose') return
    const { origin, categoryId } = flow
    const mine = ++ticket.current
    onError(null)
    setFlow({ step: 'reading', origin, categoryId, source })
    void readRecipe(source).then((end) => {
      if (mine !== ticket.current) return
      if (end.kind === 'imported') {
        setFlow({ step: 'edit', origin, recipeId: null, draft: draftOfImport(end.draft, categoryId), notice: end.notice, tried: false })
        return
      }
      if (end.kind === 'failed') onError(end.text)
      setFlow({ step: 'choose', origin, categoryId })
    })
  }

  const startBlank = (): void => {
    if (flow?.step !== 'choose') return
    setFlow({ step: 'edit', origin: flow.origin, recipeId: null, draft: blankDraft(flow.categoryId), notice: null, tried: false })
  }

  const showStep = (from: 'choose' | 'bookmark', step: 'choose' | 'bookmark'): void => {
    if (flow?.step === from) setFlow({ ...flow, step })
  }

  const changeDraft = (update: (draft: EditDraft) => EditDraft): void => {
    setFlow((current) => (current?.step === 'edit' || current?.step === 'layout' ? { ...current, draft: update(current.draft) } : current))
  }

  const pickPicture = async (): Promise<void> => {
    const picture = await choosePicture(onError)
    if (picture !== null) changeDraft((draft) => ({ ...draft, picture: { kind: 'staged', ...picture } }))
  }

  const toLayout = (): void => {
    if (flow?.step !== 'edit') return
    setFlow(titleMissing(flow.draft) ? { ...flow, tried: true } : { ...flow, step: 'layout' })
  }

  const backToEdit = (): void => {
    if (flow?.step === 'layout') setFlow({ ...flow, step: 'edit' })
  }

  const save = async (): Promise<void> => {
    if (flow?.step !== 'layout' || saving.current) return
    const { draft, recipeId } = flow
    saving.current = true
    try {
      const result = recipeId === null ? await window.api.recipes.create(createInputOf(draft)) : await window.api.recipes.update(recipeId, updateInputOf(draft))
      if (!result.ok) {
        onError(describeError(result.error))
        return
      }
      onError(null)
      await onChanged()
      close()
      setSavedTo(categories?.find((category) => category.id === draft.categoryId)?.name ?? '')
      onNavigate({ kind: 'recipe', recipeId: result.value.id })
    } finally {
      saving.current = false
    }
  }

  const openForRecipe = async (id: RecipeId, origin: BookPage, step: 'edit' | 'layout'): Promise<void> => {
    onError(null)
    const result = await window.api.recipes.get(id)
    if (!result.ok) {
      onError(describeError(result.error))
      return
    }
    open({ step, origin, recipeId: id, draft: draftOfRecipe(result.value), notice: null, tried: false }, { kind: 'editRecipe', recipeId: id })
  }

  const removeRecipe = async (recipe: RecipeSummaryView): Promise<void> => {
    if (!window.confirm(`Delete "${recipe.title}"? This cannot be undone.`)) return
    const result = await window.api.recipes.delete(recipe.id)
    if (!result.ok) {
      onError(describeError(result.error))
      return
    }
    onError(null)
    await onChanged()
    leave({ kind: 'contents' })
  }

  return {
    flow,
    savedTo,
    start,
    close,
    discard: () => {
      if (flow !== null) leave(flow.origin)
    },
    showBookmark: () => showStep('choose', 'bookmark'),
    showChoices: () => showStep('bookmark', 'choose'),
    importFrom,
    startBlank,
    changeDraft,
    choosePicture: () => void pickPicture(),
    toLayout,
    backToEdit,
    save: () => void save(),
    editRecipe: (id, origin) => void openForRecipe(id, origin, 'edit'),
    changeLayout: (id, origin) => void openForRecipe(id, origin, 'layout'),
    removeRecipe: (recipe) => void removeRecipe(recipe),
  }
}
