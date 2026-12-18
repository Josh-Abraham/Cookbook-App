export interface TextRow {
  readonly key: string
  readonly text: string
}

interface TextRowsEditorProps {
  readonly label: string
  readonly itemLabel: string
  readonly rows: readonly TextRow[]
  readonly onChange: (update: (rows: readonly TextRow[]) => readonly TextRow[]) => void
}

export function newRow(text: string): TextRow {
  return { key: crypto.randomUUID(), text }
}

function moveRow(rows: readonly TextRow[], from: number, to: number): readonly TextRow[] {
  const moved = rows[from]
  if (moved === undefined || to < 0 || to >= rows.length) return rows
  const without = rows.filter((_, index) => index !== from)
  return [...without.slice(0, to), moved, ...without.slice(to)]
}

export function TextRowsEditor({ label, itemLabel, rows, onChange }: TextRowsEditorProps) {
  return (
    <fieldset>
      <legend>{label}</legend>
      <ol>
        {rows.map((row, index) => (
          <li key={row.key}>
            <input
              aria-label={`${itemLabel} ${index + 1}`}
              value={row.text}
              onChange={(event) => {
                const text = event.target.value
                onChange((current) => current.map((item) => (item.key === row.key ? { ...item, text } : item)))
              }}
            />
            <button type="button" disabled={index === 0} onClick={() => onChange((current) => moveRow(current, index, index - 1))}>
              Move {itemLabel.toLowerCase()} {index + 1} up
            </button>
            <button
              type="button"
              disabled={index === rows.length - 1}
              onClick={() => onChange((current) => moveRow(current, index, index + 1))}
            >
              Move {itemLabel.toLowerCase()} {index + 1} down
            </button>
            <button type="button" onClick={() => onChange((current) => current.filter((item) => item.key !== row.key))}>
              Remove {itemLabel.toLowerCase()} {index + 1}
            </button>
          </li>
        ))}
      </ol>
      <button type="button" onClick={() => onChange((current) => [...current, newRow('')])}>
        Add {itemLabel.toLowerCase()}
      </button>
    </fieldset>
  )
}
