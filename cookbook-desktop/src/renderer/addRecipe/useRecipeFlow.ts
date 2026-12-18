import { useRef, useState } from 'react'
import type { CategoryId, RecipeId } from '../../recipes'
import type { CategorySummaryView, RecipeSummaryView } from '../../ipc/contract'
import type { BookPage } from '../book/bookPage'
import { choosePicture } from '../shared/choosePicture'
import { describeError } from '../shared/describeError'
import { createInputOf, updateInputOf } from './draftSave'
import { readRecipe } from './importReading'
import type { ReadingSource } from './importReading'
import { blankDraft, draftChanged, draftOfImport, draftOfRecipe, titleMissing } from '../recipePage/recipeDraft'
import type { EditDraft, EditFocus } from '../recipePage/recipeDraft'

interface FlowOrigin {
  readonly origin: BookPage
}

/** Where the person is in adding or editing a recipe; every step remembers the page to go back to. */
export type Flow =
  | (FlowOrigin & { readonly step: 'choose' | 'bookmark'; readonly categoryId: CategoryId })
  | (FlowOrigin & { readonly step: 'reading'; readonly categoryId: CategoryId; readonly source: ReadingSource })
  | (FlowOrigin & {
      readonly step: 'edit'
      readonly recipeId: RecipeId | null
      readonly draft: EditDraft
      /** The draft as the flow opened with it, to tell whether leaving would lose changes. */
      readonly initial: EditDraft
      readonly notice: string | null
      /** Set once "Save" was tried, so a missing name can be explained. */
      readonly tried: boolean
      readonly focus: EditFocus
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
  readonly save: () => void
  readonly editRecipe: (id: RecipeId, origin: BookPage) => void
  /** Opens the recipe for editing with the cursor in its notes box. */
  readonly addNote: (id: RecipeId, origin: BookPage) => void
  /** True when nothing would be lost by leaving the editing spread; otherwise asks the person, and is true only if they agree. */
  readonly confirmLeave: () => boolean
  readonly removeRecipe: (recipe: RecipeSummaryView) => void
}

interface RecipeFlowOptions {
  readonly categories: readonly CategorySummaryView[] | null
  readonly onNavigate: (page: BookPage) => void
  readonly onChanged: () => Promise<void>
  readonly onError: (text: string | null) => void
}

const NO_SECTIONS_TEXT = 'Add a section first, then add the recipe to it.'

/** The add, edit and delete flow for recipes, kept above the pages so the header and both pages share it. */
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
        const draft = draftOfImport(end.draft, categoryId)
        setFlow({ step: 'edit', origin, recipeId: null, draft, initial: draft, notice: end.notice, tried: false, focus: 'none' })
        return
      }
      if (end.kind === 'failed') onError(end.text)
      setFlow({ step: 'choose', origin, categoryId })
    })
  }

  const startBlank = (): void => {
    if (flow?.step !== 'choose') return
    const draft = blankDraft(flow.categoryId)
    setFlow({ step: 'edit', origin: flow.origin, recipeId: null, draft, initial: draft, notice: null, tried: false, focus: 'none' })
  }

  const showStep = (from: 'choose' | 'bookmark', step: 'choose' | 'bookmark'): void => {
    if (flow?.step === from) setFlow({ ...flow, step })
  }

  const changeDraft = (update: (draft: EditDraft) => EditDraft): void => {
    setFlow((current) => (current?.step === 'edit' ? { ...current, draft: update(current.draft) } : current))
  }

  const pickPicture = async (): Promise<void> => {
    const picture = await choosePicture(onError)
    if (picture !== null) changeDraft((draft) => ({ ...draft, picture: { kind: 'staged', ...picture } }))
  }

  const save = async (): Promise<void> => {
    if (flow?.step !== 'edit' || saving.current) return
    if (titleMissing(flow.draft)) {
      setFlow({ ...flow, tried: true })
      return
    }
    const { draft, recipeId } = flow
    const mine = ticket.current
    saving.current = true
    try {
      const result = recipeId === null ? await window.api.recipes.create(createInputOf(draft)) : await window.api.recipes.update(recipeId, updateInputOf(draft))
      if (!result.ok) {
        onError(describeError(result.error))
        return
      }
      await onChanged()
      if (mine !== ticket.current) return
      onError(null)
      close()
      setSavedTo(categories?.find((category) => category.id === draft.categoryId)?.name ?? '')
      onNavigate({ kind: 'recipe', recipeId: result.value.id })
    } finally {
      saving.current = false
    }
  }

  const openForRecipe = async (id: RecipeId, origin: BookPage, focus: EditFocus): Promise<void> => {
    const mine = ++ticket.current
    onError(null)
    const result = await window.api.recipes.get(id)
    if (mine !== ticket.current) return
    if (!result.ok) {
      onError(describeError(result.error))
      return
    }
    const draft = draftOfRecipe(result.value)
    open({ step: 'edit', origin, recipeId: id, draft, initial: draft, notice: null, tried: false, focus }, { kind: 'editRecipe', recipeId: id })
  }

  const confirmLeave = (): boolean => {
    if (flow?.step !== 'edit' || !draftChanged(flow.initial, flow.draft)) return true
    return window.confirm(`Discard your changes to ${flow.draft.title.trim() || 'this recipe'}?`)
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
    save: () => void save(),
    editRecipe: (id, origin) => void openForRecipe(id, origin, 'none'),
    addNote: (id, origin) => void openForRecipe(id, origin, 'notes'),
    confirmLeave,
    removeRecipe: (recipe) => void removeRecipe(recipe),
  }
}
