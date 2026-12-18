import type { ErrorDefinition } from './catalogue'

export interface AppErrorOptions {
  readonly params?: Readonly<Record<string, string | number>>
  readonly cause?: unknown
}

function fillTemplate(template: string, params: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{(\w+)\}/g, (placeholder, name: string) => {
    const value = params[name]
    return value === undefined ? placeholder : String(value)
  })
}

/** The only error type application code throws; built from a catalogue definition. */
export class AppError extends Error {
  readonly code: string
  readonly status: number
  readonly userMessage: string | undefined

  constructor(definition: ErrorDefinition, options: AppErrorOptions = {}) {
    super(fillTemplate(definition.message, options.params ?? {}), { cause: options.cause })
    this.name = 'AppError'
    this.code = definition.code
    this.status = definition.status
    this.userMessage =
      definition.userMessage === undefined ? undefined : fillTemplate(definition.userMessage, options.params ?? {})
  }
}
