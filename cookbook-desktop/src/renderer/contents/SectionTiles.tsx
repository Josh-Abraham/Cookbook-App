import type { CategoryId } from '../../recipes'
import type { CategorySummaryView } from '../../ipc/contract'
import { colorHex, recipeCountLabel } from '../sections/sectionLook'
import { sectionPicture } from '../sections/sectionPicture'

interface SectionTilesProps {
  readonly categories: readonly CategorySummaryView[]
  readonly onOpenSection: (id: CategoryId) => void
  readonly onAddSection: () => void
}

export function SectionTiles({ categories, onOpenSection, onAddSection }: SectionTilesProps) {
  return (
    <div>
      <div className="cap tiles-heading">Sections</div>
      <div className="tiles">
        {categories.map((category) => {
          const picture = sectionPicture(category)
          return (
            <button key={category.id} type="button" className="tile" onClick={() => onOpenSection(category.id)}>
              <span className="tile-picture" style={{ borderBottomColor: colorHex(category.color) }}>
                {picture === null ? <span className="tile-empty">No picture yet</span> : <img src={picture} alt="" />}
              </span>
              <span className="tile-label">
                <span className="tile-name">{category.name}</span>
                <span className="tile-count">{recipeCountLabel(category.recipeCount)}</span>
              </span>
            </button>
          )
        })}
        <button type="button" className="tile new" onClick={onAddSection}>
          + Add a section
        </button>
      </div>
    </div>
  )
}
