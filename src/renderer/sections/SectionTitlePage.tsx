import { useState } from 'react'
import type { SectionRemoval } from './sectionRemoval'

interface SectionTitlePageProps {
  readonly name: string
  readonly colorHex: string
  readonly pictureUrl: string | null
  readonly countText: string
  readonly pictureAction?: { readonly label: string; readonly onClick: () => void }
  readonly removal?: SectionRemoval
}

function RemoveSection({ name, removal }: { readonly name: string; readonly removal: SectionRemoval }) {
  const [confirming, setConfirming] = useState(false)
  switch (removal.kind) {
    case 'lastSection':
      return null
    case 'hasRecipes':
      return (
        <p className="section-remove-note">
          To remove this section, move or delete its {removal.count === 1 ? 'recipe' : `${removal.count} recipes`} first.
        </p>
      )
    case 'allowed':
      return confirming ? (
        <div className="section-remove-confirm" role="group" aria-label={`Remove ${name}?`}>
          <span>Remove {name}?</span>
          <button type="button" className="btn dark" onClick={removal.onRemove}>
            Remove
          </button>
          <button type="button" className="add" onClick={() => setConfirming(false)}>
            Keep it
          </button>
        </div>
      ) : (
        <button type="button" className="add section-remove" onClick={() => setConfirming(true)}>
          Remove this section
        </button>
      )
    default: {
      const unhandled: never = removal
      return unhandled
    }
  }
}

/** A section's title page: the taped picture, colour bar, name and recipe count. */
export function SectionTitlePage({ name, colorHex, pictureUrl, countText, pictureAction, removal }: SectionTitlePageProps) {
  return (
    <div className="section-title">
      <div className="photo-frame">
        <span className="tape" aria-hidden="true" />
        <div className="photo-area">
          {pictureUrl === null ? <span className="photo-empty">No picture yet</span> : <img src={pictureUrl} alt={name} />}
        </div>
      </div>
      <div className="color-bar" style={{ background: colorHex }} aria-hidden="true" />
      <div className="cap">Section</div>
      <div className="section-name">{name}</div>
      <div className="section-ornament" aria-hidden="true">
        —·❦·—
      </div>
      <div className="section-count">{countText}</div>
      {pictureAction === undefined ? null : (
        <button type="button" className="add" onClick={pictureAction.onClick}>
          {pictureAction.label}
        </button>
      )}
      {removal === undefined ? null : <RemoveSection name={name} removal={removal} />}
    </div>
  )
}
