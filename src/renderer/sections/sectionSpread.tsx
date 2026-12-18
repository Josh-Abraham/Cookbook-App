import type { RecipeId } from '../../recipes'
import type { CategorySummaryView, RecipeSummaryView } from '../../ipc/contract'
import type { Spread } from '../book/BookShell'
import type { NumberedRecipe } from '../book/pageNumbers'
import { recipeMeta } from '../shared/recipeMeta'
import { SectionTitlePage } from './SectionTitlePage'
import type { SectionRemoval } from './sectionRemoval'
import { colorHex, recipeCountLabel } from './sectionLook'
import { sectionPicture } from './sectionPicture'
import './sections.css'

interface SectionSpreadProps {
  readonly category: CategorySummaryView
  readonly page: number
  readonly recipes: readonly NumberedRecipe<RecipeSummaryView>[]
  readonly onOpenRecipe: (id: RecipeId) => void
  readonly onAddRecipe: () => void
  readonly onChangePicture: () => void
  readonly removal: SectionRemoval
}

/** A section's pages: title page with its picture on the left, the list of its recipes on the right. */
export function sectionSpread({ category, page, recipes, onOpenRecipe, onAddRecipe, onChangePicture, removal }: SectionSpreadProps): Spread {
  const picture = sectionPicture(category)
  return {
    left: {
      header: category.name,
      pageLabel: String(page),
      body: (
        <SectionTitlePage
          key={category.id}
          name={category.name}
          colorHex={colorHex(category.color)}
          pictureUrl={picture}
          countText={recipeCountLabel(recipes.length)}
          pictureAction={{ label: picture === null ? 'Add a picture…' : 'Change the picture', onClick: onChangePicture }}
          removal={removal}
        />
      ),
    },
    right: {
      header: category.name,
      pageLabel: String(page + 1),
      body: (
        <div className="section-list">
          <h2 className="h section-list-title">In this section</h2>
          {recipes.map(({ recipe, page: recipePage }) => (
            <div key={recipe.id} className="section-row">
              <button type="button" className="toc" onClick={() => onOpenRecipe(recipe.id)}>
                <span>{recipe.title}</span>
                <span className="toc-dots" />
                <span className="toc-page">{recipePage}</span>
              </button>
              <div className="section-meta">{recipeMeta(recipe)}</div>
            </div>
          ))}
          {recipes.length === 0 ? <p className="section-empty">No recipes here yet.</p> : null}
          <div className="section-list-add">
            <button type="button" className="add" onClick={onAddRecipe}>
              + Add a recipe to this section
            </button>
          </div>
        </div>
      ),
    },
  }
}
