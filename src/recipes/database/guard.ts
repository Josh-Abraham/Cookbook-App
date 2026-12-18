import { ERRORS } from '../../errors/catalogue'
import { AppError } from '../../errors/appError'

/** Runs a database operation, translating any non-catalogue failure into DATABASE_FAILURE. */
export function guardDatabase<Result>(operation: () => Result): Result {
  try {
    return operation()
  } catch (error: unknown) {
    if (error instanceof AppError) throw error
    throw new AppError(ERRORS.DATABASE_FAILURE, { cause: error })
  }
}
