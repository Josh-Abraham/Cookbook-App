import { describe, expect, it } from 'vitest'
import { AppError } from './appError'
import { ERRORS } from './catalogue'

describe('picture errors', () => {
  it('RECIPE_IMAGE_INVALID is a 400 with the choose-again message', () => {
    const error = new AppError(ERRORS.RECIPE_IMAGE_INVALID)
    expect(error.status).toBe(400)
    expect(error.userMessage).toBe('That picture is no longer available. Choose it again.')
  })

  it('IMAGE_STORAGE_FAILURE is a 500 with the disk-space message', () => {
    const error = new AppError(ERRORS.IMAGE_STORAGE_FAILURE)
    expect(error.status).toBe(500)
    expect(error.userMessage).toBe('The picture could not be saved. Check that the disk has free space.')
  })
})
