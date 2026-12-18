import { useEffect, useState } from 'react'
import type { RecipeId } from '../../recipes'
import type { RecipeView } from '../../ipc/contract'
import { describeError } from '../shared/describeError'

/**
 * The full recipe for a spread, or null while it first loads or when no recipe is open.
 * A new `loadCount` fetches it again; the recipe already shown stays up until the fresh copy arrives.
 */
export function useRecipeView(id: RecipeId | null, loadCount: number, onError: (text: string) => void): RecipeView | null {
  const [recipe, setRecipe] = useState<RecipeView | null>(null)

  useEffect(() => {
    if (id === null) return
    let current = true
    void window.api.recipes.get(id).then((result) => {
      if (!current) return
      if (result.ok) setRecipe(result.value)
      else onError(describeError(result.error))
    })
    return () => {
      current = false
    }
  }, [id, loadCount, onError])

  return recipe !== null && recipe.id === id ? recipe : null
}
