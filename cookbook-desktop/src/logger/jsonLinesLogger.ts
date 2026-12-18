import { appendFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import type { LogFields, Logger } from './logger'

type Level = 'debug' | 'info' | 'warn' | 'error'

export interface JsonLinesLoggerOptions {
  readonly filePath: string
  readonly now: () => Date
}

/** Appends one JSON object per line to filePath. */
export function createJsonLinesLogger(options: JsonLinesLoggerOptions): Logger {
  mkdirSync(dirname(options.filePath), { recursive: true })

  const write = (level: Level, message: string, fields: LogFields = {}): void => {
    const line = JSON.stringify({ time: options.now().toISOString(), level, message, ...fields })
    appendFileSync(options.filePath, `${line}\n`)
  }

  return {
    debug: (message, fields) => write('debug', message, fields),
    info: (message, fields) => write('info', message, fields),
    warn: (message, fields) => write('warn', message, fields),
    error: (message, fields) => write('error', message, fields),
  }
}
