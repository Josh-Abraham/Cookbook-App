import { describe, expect, it } from 'vitest'
import { AppError } from './appError'
import { ERRORS } from './catalogue'

describe('section and listing errors', () => {
  it.each([
    [ERRORS.CATEGORY_ID_INVALID, 'CATEGORY_ID_INVALID', 400],
    [ERRORS.RECIPE_LIST_INVALID, 'RECIPE_LIST_INVALID', 400],
    [ERRORS.RECIPE_MOVE_INVALID, 'RECIPE_MOVE_INVALID', 400],
    [ERRORS.CATEGORY_NAME_INVALID, 'CATEGORY_NAME_INVALID', 400],
    [ERRORS.CATEGORY_ORDER_INVALID, 'CATEGORY_ORDER_INVALID', 400],
    [ERRORS.CATEGORY_NAME_TAKEN, 'CATEGORY_NAME_TAKEN', 409],
    [ERRORS.CATEGORY_NOT_EMPTY, 'CATEGORY_NOT_EMPTY', 409],
    [ERRORS.CATEGORY_LAST, 'CATEGORY_LAST', 409],
    [ERRORS.CATEGORY_NOT_FOUND, 'CATEGORY_NOT_FOUND', 404],
  ])('%j has its code and status and a user message', (definition, code, status) => {
    const error = new AppError(definition, { params: { name: 'X', issues: 'i', id: 1 } })
    expect(error.code).toBe(code)
    expect(error.status).toBe(status)
    expect(error.userMessage).toBeTruthy()
    expect(error.userMessage).not.toMatch(/\{\w+\}/)
  })

  it('uses the specified user messages', () => {
    expect(new AppError(ERRORS.CATEGORY_NAME_INVALID, { params: { issues: 'x' } }).userMessage).toBe('Section names must be 1 to 60 characters.')
    expect(new AppError(ERRORS.CATEGORY_NAME_TAKEN, { params: { name: 'Sides' } }).userMessage).toBe('There is already a section called Sides.')
    expect(new AppError(ERRORS.CATEGORY_NOT_EMPTY, { params: { name: 'Mains' } }).userMessage).toBe('Move or delete the recipes in Mains first.')
    expect(new AppError(ERRORS.CATEGORY_LAST).userMessage).toBe('A cookbook needs at least one section.')
  })
})
