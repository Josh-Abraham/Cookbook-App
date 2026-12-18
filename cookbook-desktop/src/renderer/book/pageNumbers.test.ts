import { describe, expect, it } from 'vitest'
import { parseCategoryId, parseRecipeId } from '../../recipes/ids'
import { pagePosition } from './bookPage'
import { numberPages } from './pageNumbers'

const section = (id: number) => ({ id: parseCategoryId(id) })
const recipe = (id: number, categoryId: number) => ({ id: parseRecipeId(id), categoryId: parseCategoryId(categoryId) })

describe('numberPages', () => {
  const book = numberPages([section(1), section(2), section(3)], [recipe(10, 3), recipe(11, 1), recipe(12, 1)])

  it('gives a section one page and each recipe its left page of two, in section order', () => {
    expect(book.sections.map((entry) => entry.page)).toEqual([3, 8, 9])
    expect(book.sections[0]?.recipes.map((entry) => entry.page)).toEqual([4, 6])
    expect(book.sections[2]?.recipes.map((entry) => entry.page)).toEqual([10])
  })

  it('groups recipes under their section in the order given, and lists them in book order', () => {
    expect(book.sections[0]?.recipes.map((entry) => entry.recipe.id)).toEqual([11, 12])
    expect(book.recipesInOrder.map((entry) => entry.recipe.id)).toEqual([11, 12, 10])
  })

  it('still gives an empty section a page', () => {
    expect(book.sections[1]?.recipes).toEqual([])
  })

  it('reports where a new section would start', () => {
    expect(book.nextPage).toBe(12)
  })

  it('starts a book with no sections at page 3', () => {
    expect(numberPages([], []).nextPage).toBe(3)
  })
})

describe('pagePosition', () => {
  const book = numberPages([section(1), section(2)], [recipe(10, 1)])

  it('places contents first, then sections and recipes by page number', () => {
    expect(pagePosition({ kind: 'contents' }, book)).toBe(0)
    expect(pagePosition({ kind: 'section', categoryId: parseCategoryId(2) }, book)).toBe(6)
    expect(pagePosition({ kind: 'recipe', recipeId: parseRecipeId(10) }, book)).toBe(4)
  })

  it('places the new-section form just before the page it will become', () => {
    const position = pagePosition({ kind: 'newSection' }, book)
    expect(position).toBeGreaterThan(6)
    expect(position).toBeLessThan(book.nextPage)
  })
})
