import type { SectionColor } from '../../recipes'
import type { Spread } from '../book/BookShell'
import { SectionTitlePage } from './SectionTitlePage'
import { SWATCHES, colorHex } from './sectionLook'
import type { NewSectionDraft } from './useNewSectionDraft'
import './sections.css'

interface NewSectionSpreadProps {
  readonly draft: NewSectionDraft
  readonly page: number
  readonly onNameChange: (name: string) => void
  readonly onColorChange: (color: SectionColor) => void
  readonly onChoosePicture: () => void
  readonly onRemovePicture: () => void
  readonly onCreate: () => void
  readonly onCancel: () => void
}

const NAME_HINT_ID = 'new-section-name-hint'

/** The new-section form on the right, with a live preview of the section's title page on the left. */
export function newSectionSpread(props: NewSectionSpreadProps): Spread {
  const { draft, page, onNameChange, onColorChange, onChoosePicture, onRemovePicture, onCreate, onCancel } = props
  const trimmedName = draft.name.trim()
  const flagged = draft.tried && trimmedName === ''
  const pictureUrl = draft.picture?.imageUrl ?? null
  return {
    left: {
      header: trimmedName === '' ? 'Your new section' : trimmedName,
      pageLabel: String(page),
      body: <SectionTitlePage name={trimmedName === '' ? 'Your new section' : trimmedName} colorHex={colorHex(draft.color)} pictureUrl={pictureUrl} countText="No recipes yet" />,
    },
    right: {
      header: 'A new section',
      pageLabel: String(page + 1),
      body: (
        <div className="new-section">
          <h2 className="h new-section-title">A new section</h2>
          <label className="field">
            <span className="cap">Name</span>
            <input
              className={flagged ? 'line name invalid' : 'line name'}
              value={draft.name}
              placeholder="Breads"
              aria-invalid={flagged}
              aria-describedby={flagged ? NAME_HINT_ID : undefined}
              onChange={(event) => onNameChange(event.target.value)}
            />
            {flagged ? (
              <p id={NAME_HINT_ID} className="field-error">
                Give the section a name.
              </p>
            ) : null}
          </label>
          <div>
            <div className="cap swatch-label" id="tab-colour">
              Tab colour
            </div>
            <div role="group" aria-labelledby="tab-colour" className="swatches">
              {SWATCHES.map((swatch) => (
                <button
                  key={swatch.name}
                  type="button"
                  className={swatch.name === draft.color ? 'swatch selected' : 'swatch'}
                  style={{ background: swatch.hex }}
                  aria-label={swatch.label}
                  aria-pressed={swatch.name === draft.color}
                  onClick={() => onColorChange(swatch.name)}
                />
              ))}
            </div>
          </div>
          <div>
            <div className="cap picture-label">Picture</div>
            <div className="picture-row">
              <div className="mini-photo">
                <div>{pictureUrl === null ? 'No picture yet' : <img src={pictureUrl} alt="" />}</div>
              </div>
              <button type="button" className="add" onClick={pictureUrl === null ? onChoosePicture : onRemovePicture}>
                {pictureUrl === null ? 'Add a picture…' : 'Remove the picture'}
              </button>
            </div>
          </div>
          <p className="form-note">It gets its own tab and title page. You can change the picture later.</p>
          <div className="form-actions">
            <button type="button" className="btn dark" onClick={onCreate}>
              Add the section
            </button>
            <button type="button" className="add" onClick={onCancel}>
              Never mind
            </button>
          </div>
        </div>
      ),
    },
  }
}
