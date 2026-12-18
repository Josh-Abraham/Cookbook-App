import { describe, expect, it } from 'vitest'
import { AppError } from '../errors/appError'
import { createSingleFlight } from './singleFlight'

describe('createSingleFlight', () => {
  it('rejects a second entry with IMPORT_BUSY while the first is held', () => {
    const flight = createSingleFlight()
    flight.enter()
    expect(() => flight.enter()).toThrow(AppError)
    expect(() => flight.enter()).toThrow(expect.objectContaining({ code: 'IMPORT_BUSY', status: 409 }))
  })

  it('allows entry again after release', () => {
    const flight = createSingleFlight()
    const release = flight.enter()
    release()
    expect(() => flight.enter()).not.toThrow()
  })

  it('keeps separate guards independent', () => {
    const first = createSingleFlight()
    first.enter()
    expect(() => createSingleFlight().enter()).not.toThrow()
  })
})
