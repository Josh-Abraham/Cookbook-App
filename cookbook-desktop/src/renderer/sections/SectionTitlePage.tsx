interface SectionTitlePageProps {
  readonly name: string
  readonly colorHex: string
  readonly pictureUrl: string | null
  readonly countText: string
  readonly pictureAction?: { readonly label: string; readonly onClick: () => void }
}

/** A section's title page: the taped picture, colour bar, name and recipe count. */
export function SectionTitlePage({ name, colorHex, pictureUrl, countText, pictureAction }: SectionTitlePageProps) {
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
    </div>
  )
}
