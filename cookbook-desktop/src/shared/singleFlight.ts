import { AppError } from '../errors/appError'
import { ERRORS } from '../errors/catalogue'

/** Allows one import at a time: enter() throws IMPORT_BUSY while another holds it, and returns that hold's release. */
export interface SingleFlight {
  enter(): () => void
}

export function createSingleFlight(): SingleFlight {
  let current: symbol | undefined
  return {
    enter() {
      if (current !== undefined) throw new AppError(ERRORS.IMPORT_BUSY)
      const hold = Symbol('import hold')
      current = hold
      return () => {
        if (current === hold) current = undefined
      }
    },
  }
}
