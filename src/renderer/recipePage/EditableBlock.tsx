import type { CategorySummaryView } from '../../ipc/contract'
import type { Block, NoteStyle } from './layouts'
import { blockPlacement, NoteFrame, noteTextClass } from './RecipeBlock'
import { FittedTitle, fittedTitleSize } from './FittedTitle'
import { GrowingLine } from './GrowingLine'
import { AddRowButton, IngredientRows, StepRows } from './RowEditors'
import { pictureUrl, titleMissing } from './recipeDraft'
import type { DraftChange, EditDraft, EditFocus } from './recipeDraft'

/** Everything an editable page needs to show and change a draft. */
export interface EditingContext {
  readonly draft: EditDraft
  readonly categories: readonly CategorySummaryView[]
  /** Set once a save was tried, so a missing name can be explained. */
  readonly tried: boolean
  readonly focus: EditFocus
  readonly onChange: DraftChange
  readonly onChoosePicture: () => void
}

interface EditableBlockProps {
  readonly block: Block
  readonly noteStyle: NoteStyle
  readonly editing: EditingContext
}

interface TitleFieldsProps {
  readonly editing: EditingContext
  readonly size: number
  readonly align: 'left' | 'center'
  readonly onDark: boolean
}

const DEFAULT_TITLE_SIZE = 38
const DEFAULT_TEXT_SIZE = 16
const EDIT_TITLE_MAX_SIZE = 34
const TITLE_HINT_ID = 'recipe-title-hint'

/** One block of a recipe page in edit mode: the same position as in view mode, with inputs in place of text. */
export function EditableBlock({ block, noteStyle, editing }: EditableBlockProps) {
  return (
    <div className="block" style={blockPlacement(block)}>
      {renderBody(block, noteStyle, editing)}
    </div>
  )
}

function renderBody(block: Block, noteStyle: NoteStyle, editing: EditingContext) {
  const { options } = block
  const { draft, onChange } = editing
  const textSize = options.size ?? DEFAULT_TEXT_SIZE
  switch (block.kind) {
    case 'title': {
      const size = Math.min(options.size ?? DEFAULT_TITLE_SIZE, EDIT_TITLE_MAX_SIZE)
      return (
        <FittedTitle size={size} title={draft.title}>
          <TitleFields editing={editing} size={size} align={options.align ?? 'left'} onDark={false} />
        </FittedTitle>
      )
    }
    case 'picture':
      return <PictureEditor editing={editing} overlay={options.overlay === true} />
    case 'ingredients':
      return (
        <>
          <h3 className="cap block-heading">Ingredients</h3>
          <div style={{ columnCount: options.cols ?? 1, columnGap: 20, fontSize: textSize }}>
            <IngredientRows rows={draft.ingredients} onChange={onChange} />
          </div>
          <AddRowButton field="ingredients" label="+ another ingredient" onChange={onChange} />
        </>
      )
    case 'method':
      return (
        <div style={{ fontSize: textSize }}>
          <h3 className="cap block-heading">Method</h3>
          <StepRows rows={draft.instructions} onChange={onChange} />
          <AddRowButton field="instructions" label="+ another step" onChange={onChange} />
        </div>
      )
    case 'notes':
      return (
        <NoteFrame style={noteStyle}>
          <textarea
            className={`edit-field ${noteTextClass(noteStyle)}`}
            rows={3}
            aria-label="Notes"
            autoFocus={editing.focus === 'notes'}
            value={draft.notes}
            placeholder="Tips, where it came from, who loves it"
            onChange={(event) => onChange((current) => ({ ...current, notes: event.target.value }))}
          />
        </NoteFrame>
      )
    case 'flow':
      return (
        <div className="flow">
          <h3 className="cap flow-heading">Ingredients</h3>
          <IngredientRows rows={draft.ingredients} onChange={onChange} />
          <AddRowButton field="ingredients" label="+ another ingredient" onChange={onChange} />
          <h3 className="cap flow-heading later">Method</h3>
          <StepRows rows={draft.instructions} onChange={onChange} />
          <AddRowButton field="instructions" label="+ another step" onChange={onChange} />
        </div>
      )
  }
}

/** Section, name, time and servings: the title block's contents, or the photo overlay's. */
function TitleFields({ editing, size, align, onDark }: TitleFieldsProps) {
  const { draft, categories, tried, onChange } = editing
  const showHint = titleMissing(draft) && tried
  return (
    <div className={onDark ? 'title-fields on-dark' : 'title-fields'} style={{ textAlign: align }}>
      <select
        className="edit-field edit-section"
        aria-label="Section of the book"
        value={draft.categoryId}
        onChange={(event) => {
          const selected = categories.find((category) => String(category.id) === event.target.value)
          if (selected !== undefined) onChange((current) => ({ ...current, categoryId: selected.id }))
        }}
      >
        {categories.map((category) => (
          <option key={category.id} value={category.id}>
            {category.name}
          </option>
        ))}
      </select>
      <GrowingLine
        className="edit-title"
        style={{ fontSize: fittedTitleSize(size), textAlign: align }}
        ariaLabel="Recipe name"
        value={draft.title}
        placeholder="Name this recipe"
        invalid={showHint}
        describedBy={showHint ? TITLE_HINT_ID : undefined}
        onChange={(title) => onChange((current) => ({ ...current, title }))}
      />
      {showHint ? (
        <p id={TITLE_HINT_ID} className="field-error">
          Give the recipe a name before saving.
        </p>
      ) : null}
      <div className="edit-meta" style={{ justifyContent: align === 'center' ? 'center' : 'flex-start' }}>
        <input className="edit-field" aria-label="Total time" value={draft.totalTime} placeholder="Time" onChange={(event) => onChange((current) => ({ ...current, totalTime: event.target.value }))} />
        <input className="edit-field" aria-label="Makes" value={draft.yield} placeholder="Servings" onChange={(event) => onChange((current) => ({ ...current, yield: event.target.value }))} />
      </div>
    </div>
  )
}

/** The picture, with its two buttons in a corner; the photo layout's overlay fields sit on it but are not part of the buttons. */
function PictureEditor({ editing, overlay }: { readonly editing: EditingContext; readonly overlay: boolean }) {
  const { draft, onChange, onChoosePicture } = editing
  const url = pictureUrl(draft.picture)
  return (
    <div className="picture-block">
      {url === null ? 'Recipe picture' : <img src={url} alt="" />}
      {overlay ? (
        <div className="picture-overlay">
          <TitleFields editing={editing} size={EDIT_TITLE_MAX_SIZE} align="left" onDark />
        </div>
      ) : null}
      <div className="picture-tools">
        <button type="button" onClick={onChoosePicture}>
          Change picture
        </button>
        {url === null ? null : (
          <button type="button" onClick={() => onChange((current) => ({ ...current, picture: { kind: 'none' } }))}>
            Remove picture
          </button>
        )}
      </div>
    </div>
  )
}
