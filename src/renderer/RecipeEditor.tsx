import { useState } from 'react'
import type { FormEvent } from 'react'
import type { CategoryId } from '../domain/ids'
import type { RecipeDraft, StagedPicture } from '../domain/importOutcome'
import type { Category, UpdateRecipeInput } from '../domain/recipe'
import type { RecipeView } from '../ipc/contract'
import { newRow, TextRowsEditor } from './TextRowsEditor'
import type { TextRow } from './TextRowsEditor'

interface RecipeEditorProps {
  readonly recipe: RecipeView | null
  readonly importedDraft: RecipeDraft | null
  readonly notice: string | null
  readonly categories: readonly Category[]
  readonly defaultCategoryId: CategoryId
  readonly errorText: string | null
  readonly onSave: (input: UpdateRecipeInput) => Promise<void>
  readonly onChoosePicture: () => Promise<StagedPicture | null>
  readonly onCancel: () => void
}

interface Draft {
  readonly title: string
  readonly categoryId: CategoryId
  readonly totalTime: string
  readonly yield: string
  readonly ingredients: readonly TextRow[]
  readonly instructions: readonly TextRow[]
  readonly notes: string
}

function toDraft(source: RecipeView | RecipeDraft | null, defaultCategoryId: CategoryId): Draft {
  return {
    title: source?.title ?? '',
    categoryId: source !== null && 'categoryId' in source ? source.categoryId : defaultCategoryId,
    totalTime: source?.totalTime ?? '',
    yield: source?.yield ?? '',
    ingredients: (source?.ingredients ?? []).map(newRow),
    instructions: (source?.instructions ?? []).map(newRow),
    notes: source?.notes ?? '',
  }
}

type Picture = { readonly kind: 'keep' } | { readonly kind: 'none' } | ({ readonly kind: 'staged' } & StagedPicture)

function initialPicture(recipe: RecipeView | null, importedDraft: RecipeDraft | null): Picture {
  if (recipe !== null) return { kind: 'keep' }
  return importedDraft?.image == null ? { kind: 'none' } : { kind: 'staged', ...importedDraft.image }
}

function shownPictureUrl(picture: Picture, recipe: RecipeView | null): string | null {
  if (picture.kind === 'staged') return picture.imageUrl
  return picture.kind === 'keep' ? (recipe?.imageUrl ?? null) : null
}

function nonBlankTexts(rows: readonly TextRow[]): string[] {
  return rows.map((row) => row.text).filter((text) => text.trim() !== '')
}

export function RecipeEditor({ recipe, importedDraft, notice, categories, defaultCategoryId, errorText, onSave, onChoosePicture, onCancel }: RecipeEditorProps) {
  const [draft, setDraft] = useState(() => toDraft(recipe ?? importedDraft, defaultCategoryId))
  const [picture, setPicture] = useState<Picture>(() => initialPicture(recipe, importedDraft))
  const pictureUrl = shownPictureUrl(picture, recipe)

  const choosePicture = async (): Promise<void> => {
    const chosen = await onChoosePicture()
    if (chosen !== null) setPicture({ kind: 'staged', ...chosen })
  }

  const submit = (event: FormEvent): void => {
    event.preventDefault()
    void onSave({
      title: draft.title,
      categoryId: draft.categoryId,
      totalTime: draft.totalTime,
      yield: draft.yield,
      ingredients: nonBlankTexts(draft.ingredients),
      instructions: nonBlankTexts(draft.instructions),
      notes: draft.notes,
      image: picture.kind === 'staged' ? { kind: 'staged', token: picture.token } : { kind: picture.kind },
    })
  }

  return (
    <form onSubmit={submit}>
      <h2>{recipe === null ? 'New recipe' : 'Edit recipe'}</h2>
      {notice === null ? null : <p role="status">{notice}</p>}
      {errorText === null ? null : <p role="alert">{errorText}</p>}
      <p>
        <label>
          Title <input value={draft.title} onChange={(event) => setDraft((d) => ({ ...d, title: event.target.value }))} />
        </label>
      </p>
      <p>
        <label>
          Category{' '}
          <select
            value={draft.categoryId}
            onChange={(event) => {
              const selected = categories.find((category) => String(category.id) === event.target.value)
              if (selected !== undefined) setDraft((d) => ({ ...d, categoryId: selected.id }))
            }}
          >
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </label>
      </p>
      <p>
        <label>
          Total time{' '}
          <input value={draft.totalTime} onChange={(event) => setDraft((d) => ({ ...d, totalTime: event.target.value }))} />
        </label>
      </p>
      <p>
        <label>
          Yield <input value={draft.yield} onChange={(event) => setDraft((d) => ({ ...d, yield: event.target.value }))} />
        </label>
      </p>
      <section aria-label="Picture">
        {pictureUrl === null ? <p>No picture</p> : <img src={pictureUrl} alt="Recipe" style={{ maxWidth: 240, maxHeight: 240 }} />}
        <p>
          <button type="button" onClick={() => void choosePicture()}>
            Choose picture…
          </button>{' '}
          {pictureUrl === null ? null : (
            <button type="button" onClick={() => setPicture({ kind: 'none' })}>
              Remove picture
            </button>
          )}
        </p>
      </section>
      <TextRowsEditor
        label="Ingredients"
        itemLabel="Ingredient"
        rows={draft.ingredients}
        onChange={(update) => setDraft((d) => ({ ...d, ingredients: update(d.ingredients) }))}
      />
      <TextRowsEditor
        label="Instructions"
        itemLabel="Step"
        rows={draft.instructions}
        onChange={(update) => setDraft((d) => ({ ...d, instructions: update(d.instructions) }))}
      />
      <p>
        <label>
          Notes <textarea value={draft.notes} onChange={(event) => setDraft((d) => ({ ...d, notes: event.target.value }))} />
        </label>
      </p>
      <p>
        <button type="submit">Save</button> <button type="button" onClick={onCancel}>Cancel</button>
      </p>
    </form>
  )
}
