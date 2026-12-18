import type { Category } from '../domain/recipe'
import type { RecipeSummaryView } from '../ipc/contract'

interface RecipeListProps {
  readonly recipes: readonly RecipeSummaryView[]
  readonly categories: readonly Category[]
  readonly disabled: boolean
  readonly onNew: () => void
  readonly onEdit: (recipe: RecipeSummaryView) => void
  readonly onDelete: (recipe: RecipeSummaryView) => void
}

export function RecipeList({ recipes, categories, disabled, onNew, onEdit, onDelete }: RecipeListProps) {
  return (
    <section>
      <h2>Recipes</h2>
      <button type="button" disabled={disabled} onClick={onNew}>New recipe</button>
      {recipes.length === 0 ? <p>No recipes yet. Create your first one.</p> : null}
      {categories.map((category) => {
        const inCategory = recipes.filter((recipe) => recipe.categoryId === category.id)
        if (inCategory.length === 0) return null
        return (
          <section key={category.id} aria-label={category.name}>
            <h3>{category.name}</h3>
            <ul>
              {inCategory.map((recipe) => (
                <li key={recipe.id}>
                  {recipe.title}{' '}
                  <button type="button" disabled={disabled} onClick={() => onEdit(recipe)}>Edit {recipe.title}</button>{' '}
                  <button type="button" onClick={() => onDelete(recipe)}>Delete {recipe.title}</button>
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </section>
  )
}
