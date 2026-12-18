import { withBlankRow, withoutRow, withRowMoved, withRowText } from './draftRows'
import { GrowingLine } from './GrowingLine'
import { RowMenu } from './RowMenu'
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

/** Move up, move down and remove, in one menu at the end of a row, shown while the row is hovered or focused. */
function RowActions({ rowKey, field, label, index, count, onChange }: RowActionsProps) {
  const move = (direction: RowDirection) => () => onChange((draft) => withRowMoved(draft, field, rowKey, direction))
  return (
    <RowMenu
      rowName={`${capitalised(label)} ${index + 1}`}
      items={[
        { label: 'Move up', disabled: index === 0, onChoose: move('up') },
        { label: 'Move down', disabled: index === count - 1, onChoose: move('down') },
        { label: 'Remove', onChoose: () => onChange((draft) => withoutRow(draft, field, rowKey)) },
      ]}
    />
  )
}

function capitalised(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export function IngredientRows({ rows, onChange }: RowsProps) {
  return rows.map((row, index) => (
    <div key={row.key} className="ingredient-row edit-row">
      <GrowingLine
        ariaLabel={`Ingredient ${index + 1}`}
        value={row.text}
        placeholder="2 cups flour"
        onChange={(text) => onChange((draft) => withRowText(draft, 'ingredients', row.key, text))}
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
        className="edit-field grow"
        rows={1}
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
