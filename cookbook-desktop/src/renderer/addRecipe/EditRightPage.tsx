import { withBlankRow, withoutRow, withRowMoved, withRowText } from './draftRows'
import type { RowDirection, RowField } from './draftRows'
import type { EditDraft, TextRow } from './recipeDraft'

interface EditRightPageProps {
  readonly draft: EditDraft
  readonly notice: string | null
  readonly onChange: (update: (draft: EditDraft) => EditDraft) => void
}

interface RowsProps {
  readonly rows: readonly TextRow[]
  readonly field: RowField
  readonly onChange: (update: (draft: EditDraft) => EditDraft) => void
}

function RemoveIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  )
}

interface RowActionsProps {
  readonly rowKey: string
  readonly field: RowField
  readonly label: string
  readonly index: number
  readonly count: number
  readonly onChange: (update: (draft: EditDraft) => EditDraft) => void
}

function ArrowIcon({ direction }: { readonly direction: RowDirection }) {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
      <path d={direction === 'up' ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'} />
    </svg>
  )
}

/** Move up, move down and remove, for one ingredient or step row. */
function RowActions({ rowKey, field, label, index, count, onChange }: RowActionsProps) {
  const move = (direction: RowDirection) => onChange((draft) => withRowMoved(draft, field, rowKey, direction))
  return (
    <>
      <span className="move">
        <button type="button" aria-label={`Move ${label} ${index + 1} up`} disabled={index === 0} onClick={() => move('up')}>
          <ArrowIcon direction="up" />
        </button>
        <button type="button" aria-label={`Move ${label} ${index + 1} down`} disabled={index === count - 1} onClick={() => move('down')}>
          <ArrowIcon direction="down" />
        </button>
      </span>
      <button type="button" className="x" aria-label={`Remove ${label} ${index + 1}`} onClick={() => onChange((draft) => withoutRow(draft, field, rowKey))}>
        <RemoveIcon />
      </button>
    </>
  )
}

function IngredientRows({ rows, field, onChange }: RowsProps) {
  return rows.map((row, index) => (
    <div key={row.key} className="row">
      <input
        className="line"
        aria-label={`Ingredient ${index + 1}`}
        value={row.text}
        placeholder="2 cups flour"
        onChange={(event) => onChange((draft) => withRowText(draft, field, row.key, event.target.value))}
      />
      <RowActions rowKey={row.key} field={field} label="ingredient" index={index} count={rows.length} onChange={onChange} />
    </div>
  ))
}

function StepRows({ rows, field, onChange }: RowsProps) {
  return rows.map((row, index) => (
    <div key={row.key} className="row step">
      <span className="step-no" aria-hidden="true">
        {index + 1}
      </span>
      <textarea
        className="line"
        rows={2}
        aria-label={`Step ${index + 1}`}
        value={row.text}
        onChange={(event) => onChange((draft) => withRowText(draft, field, row.key, event.target.value))}
      />
      <RowActions rowKey={row.key} field={field} label="step" index={index} count={rows.length} onChange={onChange} />
    </div>
  ))
}

/** The import notice, then the ingredient and method rows. */
export function EditRightPage({ draft, notice, onChange }: EditRightPageProps) {
  return (
    <div className="edit-right">
      {notice === null ? null : (
        <div role="note" className="import-notice">
          {notice}
        </div>
      )}
      <section aria-labelledby="edit-ingredients" className="rows">
        <h3 id="edit-ingredients" className="h rows-title">
          Ingredients
        </h3>
        <IngredientRows rows={draft.ingredients} field="ingredients" onChange={onChange} />
        <div>
          <button type="button" className="add" onClick={() => onChange((current) => withBlankRow(current, 'ingredients'))}>
            + another ingredient
          </button>
        </div>
      </section>
      <section aria-labelledby="edit-method" className="rows">
        <h3 id="edit-method" className="h rows-title">
          Method
        </h3>
        <StepRows rows={draft.instructions} field="instructions" onChange={onChange} />
        <div>
          <button type="button" className="add" onClick={() => onChange((current) => withBlankRow(current, 'instructions'))}>
            + another step
          </button>
        </div>
      </section>
    </div>
  )
}
