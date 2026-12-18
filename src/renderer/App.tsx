import { useCallback, useEffect, useRef, useState } from 'react'
import type { ApiError, FileImportResult, RecipeSummaryView, RecipeView, Result } from '../ipc/contract'
import type { CategorySummary } from '../domain/category'
import type { UpdateRecipeInput } from '../domain/recipe'
import type { FileImportOutcome, ImportOutcome, PasteImportResult, RecipeDraft, StagedPicture } from '../domain/importOutcome'
import { BookmarkletSetup } from './BookmarkletSetup'
import { ImportBox } from './ImportBox'
import { RecipeEditor } from './RecipeEditor'
import { RecipeList } from './RecipeList'

interface EditorScreen {
  readonly kind: 'editor'
  readonly editorKey: string
  readonly recipe: RecipeView | null
  readonly importedDraft: RecipeDraft | null
  readonly notice: string | null
}

type Screen = { readonly kind: 'list' } | EditorScreen

function describe(error: ApiError): string {
  return error.userMessage ?? error.message
}

type Imported = ImportOutcome | PasteImportResult | FileImportOutcome

type ScanKind = 'a photo' | 'a scanned PDF'

const PROOFREAD_REQUEST = 'Check for misread words.'
const HANDWRITING_PROOFREAD_REQUEST = 'Check quantities and spelling.'
const HANDWRITING_UNAVAILABLE_NOTICE = "Handwriting reading isn't working on this computer."
const HANDWRITING_SKIPPED_NOTICE = 'Some pages were too many to read as handwriting.'

function readFromHandwriting(imported: Imported): boolean {
  return 'handwritingReader' in imported && imported.handwritingReader === 'used'
}

function originNotice(imported: Imported, scanKind: ScanKind | null): string | null {
  if (readFromHandwriting(imported)) return 'Read from handwriting'
  if ('readVia' in imported && imported.readVia === 'ocr' && scanKind !== null) return `Read from ${scanKind}`
  if (!('source' in imported)) return null
  return imported.source === 'text' ? 'Imported from copied text' : 'Imported from Send to Cookbook'
}

function proofreadRequest(imported: Imported): string {
  if (readFromHandwriting(imported)) return HANDWRITING_PROOFREAD_REQUEST
  return 'readVia' in imported && imported.readVia === 'ocr' ? PROOFREAD_REQUEST : ''
}

function handwritingWarnings(imported: Imported): string[] {
  if (!('handwritingReader' in imported)) return []
  return [
    ...(imported.handwritingReader === 'unavailable' ? [HANDWRITING_UNAVAILABLE_NOTICE] : []),
    ...(imported.handwritingSkipped === undefined ? [] : [HANDWRITING_SKIPPED_NOTICE]),
  ]
}

function noticeFor(imported: Imported, scanKind: ScanKind | null): string | null {
  const origin = originNotice(imported, scanKind)
  const sentences = [proofreadRequest(imported), ...handwritingWarnings(imported)].filter((sentence) => sentence !== '')
  const tail = sentences.map((sentence) => ` ${sentence}`).join('')
  if (imported.kind === 'complete') return origin === null && tail === '' ? null : `${origin ?? 'Imported'}.${tail}`
  const missing = `the recipe is missing: ${imported.missing.join(', ')}. Add what is missing before saving.`
  return `${origin ?? 'Imported'}, but ${missing}${tail}`
}

export function App() {
  const [recipes, setRecipes] = useState<readonly RecipeSummaryView[]>([])
  const [categories, setCategories] = useState<readonly CategorySummary[]>([])
  const [screen, setScreen] = useState<Screen>({ kind: 'list' })
  const [errorText, setErrorText] = useState<string | null>(null)
  const [importing, setImporting] = useState(false)
  const draftCounter = useRef(0)

  const refresh = useCallback(async (): Promise<void> => {
    const [recipeResult, categoryResult] = await Promise.all([window.api.recipes.list(), window.api.categories.list()])
    if (recipeResult.ok) setRecipes(recipeResult.value)
    if (categoryResult.ok) setCategories(categoryResult.value)
    const failure = [recipeResult, categoryResult].find((result) => !result.ok)
    setErrorText(failure !== undefined && !failure.ok ? describe(failure.error) : null)
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const finish = async (result: Result<unknown>): Promise<void> => {
    if (!result.ok) {
      setErrorText(describe(result.error))
      return
    }
    await refresh()
    setScreen({ kind: 'list' })
  }

  const runImport = async (call: () => Promise<Result<Imported | null>>, scanKind: ScanKind | null = null): Promise<void> => {
    setImporting(true)
    setErrorText(null)
    try {
      const result = await call()
      if (!result.ok) {
        setErrorText(describe(result.error))
        return
      }
      if (result.value === null) return
      draftCounter.current += 1
      setScreen({
        kind: 'editor',
        editorKey: `draft-${draftCounter.current}`,
        recipe: null,
        importedDraft: result.value.draft,
        notice: noticeFor(result.value, scanKind),
      })
    } finally {
      setImporting(false)
    }
  }

  const importedOrNull = (result: Result<FileImportResult>): Result<Imported | null> => {
    if (!result.ok) return result
    return { ok: true, value: result.value.kind === 'imported' ? result.value.outcome : null }
  }

  const save = async (recipe: RecipeView | null, input: UpdateRecipeInput): Promise<void> => {
    const result =
      recipe === null
        ? await window.api.recipes.create({ ...input, image: input.image.kind === 'keep' ? { kind: 'none' } : input.image })
        : await window.api.recipes.update(recipe.id, input)
    await finish(result)
  }

  const choosePicture = async (): Promise<StagedPicture | null> => {
    const result = await window.api.images.stageFromFile()
    if (!result.ok) {
      setErrorText(describe(result.error))
      return null
    }
    setErrorText(null)
    return result.value.kind === 'staged' ? { token: result.value.token, imageUrl: result.value.imageUrl } : null
  }

  const edit = async (summary: RecipeSummaryView): Promise<void> => {
    setErrorText(null)
    const result = await window.api.recipes.get(summary.id)
    if (!result.ok) {
      setErrorText(describe(result.error))
      return
    }
    setScreen({ kind: 'editor', editorKey: `recipe-${summary.id}`, recipe: result.value, importedDraft: null, notice: null })
  }

  const remove = async (recipe: RecipeSummaryView): Promise<void> => {
    if (!window.confirm(`Delete "${recipe.title}"? This cannot be undone.`)) return
    await finish(await window.api.recipes.delete(recipe.id))
  }

  const firstCategory = categories[0]
  if (firstCategory === undefined) return <p>{errorText ?? 'Loading...'}</p>

  return (
    <main>
      <h1>Cookbook</h1>
      {screen.kind === 'list' ? (
        <>
          {errorText === null ? null : <p role="alert">{errorText}</p>}
          <ImportBox
            busy={importing}
            onPaste={() => void runImport(() => window.api.recipes.importFromClipboard())}
            onImportPdf={() => void runImport(async () => importedOrNull(await window.api.recipes.importFromPdf()), 'a scanned PDF')}
            onImportPhotos={() => void runImport(async () => importedOrNull(await window.api.recipes.importFromPhotos()), 'a photo')}
          />
          <BookmarkletSetup />
          <RecipeList
            recipes={recipes}
            categories={categories}
            disabled={importing}
            onNew={() => {
              setErrorText(null)
              setScreen({ kind: 'editor', editorKey: 'new', recipe: null, importedDraft: null, notice: null })
            }}
            onEdit={(recipe) => void edit(recipe)}
            onDelete={(recipe) => void remove(recipe)}
          />
        </>
      ) : (
        <RecipeEditor
          key={screen.editorKey}
          recipe={screen.recipe}
          importedDraft={screen.importedDraft}
          notice={screen.notice}
          categories={categories}
          defaultCategoryId={firstCategory.id}
          errorText={errorText}
          onSave={(input) => save(screen.recipe, input)}
          onChoosePicture={choosePicture}
          onCancel={() => {
            setErrorText(null)
            setScreen({ kind: 'list' })
          }}
        />
      )}
    </main>
  )
}
