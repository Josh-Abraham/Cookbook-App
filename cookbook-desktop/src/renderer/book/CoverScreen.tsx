import coverImage from '../assets/cover.jpg'

interface CoverScreenProps {
  readonly onOpen: () => void
  readonly onAddRecipe: () => void
}

export function CoverScreen({ onOpen, onAddRecipe }: CoverScreenProps) {
  return (
    <div className="cover-scene">
      <div className="cover-book">
        <div className="cover-edge" aria-hidden="true" />
        <button type="button" className="coverbtn" aria-label="Open Jessica's Cookbook" onClick={onOpen}>
          <img className="cover-image" src={coverImage} alt="" />
          <span className="cover-shade" aria-hidden="true" />
        </button>
      </div>
      <div className="cover-actions">
        <button type="button" className="btn large" onClick={onOpen}>
          Open the book
        </button>
        <button type="button" className="btn ghost large" onClick={onAddRecipe}>
          + Add a recipe
        </button>
      </div>
    </div>
  )
}
