export type LogFields = Readonly<Record<string, unknown>>

/** Structured logging port: a fixed message plus fields, never interpolated values. */
export interface Logger {
  debug(message: string, fields?: LogFields): void
  info(message: string, fields?: LogFields): void
  warn(message: string, fields?: LogFields): void
  error(message: string, fields?: LogFields): void
}
