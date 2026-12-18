import { withBlankRow, withoutRow, withRowMoved, withRowText } from './draftRows'
import type { RowDirection, RowField } from './draftRows'
import type { DraftChange, TextRow } from './recipeDraft'

interface RowsProps {
  readonly rows: readonly TextRow[]
  readonly onChange: DraftChange
}

interface RowActionsProps {
  readonly rowKey: string
  readonly field: RowField
  readonly label: string
  readonly index: number
  readonly count: number
  readonly onChange: DraftChange
}

function RemoveIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  )
}

function ArrowIcon({ direction }: { readonly direction: RowDirection }) {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
      <path d={direction === 'up' ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'} />
    </svg>
  )
}

/** Move up, move down and remove, laid over the end of a row while it is hovered or focused. */
function RowActions({ rowKey, field, label, index, count, onChange }: RowActionsProps) {
  const move = (direction: RowDirection) => onChange((draft) => withRowMoved(draft, field, rowKey, direction))
  return (
    <span className="row-controls">
      <button type="button" aria-label={`Move ${label} ${index + 1} up`} disabled={index === 0} onClick={() => move('up')}>
        <ArrowIcon direction="up" />
      </button>
      <button type="button" aria-label={`Move ${label} ${index + 1} down`} disabled={index === count - 1} onClick={() => move('down')}>
        <ArrowIcon direction="down" />
      </button>
      <button type="button" aria-label={`Remove ${label} ${index + 1}`} onClick={() => onChange((draft) => withoutRow(draft, field, rowKey))}>
        <RemoveIcon />
      </button>
    </span>
  )
}

export function IngredientRows({ rows, onChange }: RowsProps) {
  return rows.map((row, index) => (
    <div key={row.key} className="ingredient-row edit-row">
      <input
        className="edit-field"
        aria-label={`Ingredient ${index + 1}`}
        value={row.text}
        placeholder="2 cups flour"
        onChange={(event) => onChange((draft) => withRowText(draft, 'ingredients', row.key, event.target.value))}
      />
      <RowActions rowKey={row.key} field="ingredients" label="ingredient" index={index} count={rows.length} onChange={onChange} />
    </div>
  ))
}

export function StepRows({ rows, onChange }: RowsProps) {
  return rows.map((row, index) => (
    <div key={row.key} className="step-row edit-row">
      <span className="step-number">{index + 1}</span>
      <textarea
        className="edit-field"
        rows={2}
        aria-label={`Step ${index + 1}`}
        value={row.text}
        onChange={(event) => onChange((draft) => withRowText(draft, 'instructions', row.key, event.target.value))}
      />
      <RowActions rowKey={row.key} field="instructions" label="step" index={index} count={rows.length} onChange={onChange} />
    </div>
  ))
}

export function AddRowButton({ field, label, onChange }: { readonly field: RowField; readonly label: string; readonly onChange: DraftChange }) {
  return (
    <button type="button" className="add" onClick={() => onChange((draft) => withBlankRow(draft, field))}>
      {label}
    </button>
  )
}
