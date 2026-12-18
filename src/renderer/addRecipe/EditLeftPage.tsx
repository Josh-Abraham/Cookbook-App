import type { CategorySummaryView } from '../../ipc/contract'
import { pictureUrl, titleMissing } from './recipeDraft'
import type { EditDraft } from './recipeDraft'

interface EditLeftPageProps {
  readonly draft: EditDraft
  readonly categories: readonly CategorySummaryView[]
  readonly tried: boolean
  readonly onChange: (update: (draft: EditDraft) => EditDraft) => void
  readonly onChoosePicture: () => void
}

const TITLE_HINT_ID = 'recipe-title-hint'

/** The recipe's name, section, time, yield, picture and notes. */
export function EditLeftPage({ draft, categories, tried, onChange, onChoosePicture }: EditLeftPageProps) {
  const missing = titleMissing(draft)
  const url = pictureUrl(draft.picture)
  return (
    <div className="edit-left">
      <label className="field">
        <span className="cap">Recipe name</span>
        <input
          className={missing ? 'line recipe-name invalid' : 'line recipe-name'}
          value={draft.title}
          placeholder="Name this recipe"
          aria-invalid={missing}
          aria-describedby={missing && tried ? TITLE_HINT_ID : undefined}
          onChange={(event) => onChange((current) => ({ ...current, title: event.target.value }))}
        />
        {missing && tried ? (
          <p id={TITLE_HINT_ID} className="field-error">
            Give the recipe a name before choosing its layout.
          </p>
        ) : null}
      </label>
      <div className="edit-grid">
        <label className="field wide">
          <span className="cap">Section of the book</span>
          <select
            className="line"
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
        </label>
        <label className="field">
          <span className="cap">Total time</span>
          <input className="line" value={draft.totalTime} placeholder="45 min" onChange={(event) => onChange((current) => ({ ...current, totalTime: event.target.value }))} />
        </label>
        <label className="field">
          <span className="cap">Makes</span>
          <input className="line" value={draft.yield} placeholder="24 cookies" onChange={(event) => onChange((current) => ({ ...current, yield: event.target.value }))} />
        </label>
      </div>
      <div className="picture-row">
        <div className="polaroid">
          <div>{url === null ? 'No picture yet' : <img src={url} alt="" />}</div>
        </div>
        <button type="button" className="add" onClick={url === null ? onChoosePicture : () => onChange((current) => ({ ...current, picture: { kind: 'none' } }))}>
          {url === null ? 'Add a picture…' : 'Remove the picture'}
        </button>
      </div>
      <label className="field">
        <span className="cap">Notes</span>
        <textarea
          className="line notes"
          rows={3}
          value={draft.notes}
          placeholder="Tips, where it came from, who loves it"
          onChange={(event) => onChange((current) => ({ ...current, notes: event.target.value }))}
        />
      </label>
    </div>
  )
}
