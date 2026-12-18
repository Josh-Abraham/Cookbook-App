import { z } from 'zod'

const MAX_URL_CHARS = 2048

function toImportHref(value: string, context: z.RefinementCtx): string {
  const reject = (message: string): never => {
    context.addIssue({ code: 'custom', message })
    return z.NEVER
  }
  if (value.length > MAX_URL_CHARS) return reject('address is too long')
  if (!URL.canParse(value)) return reject('not a valid address')
  const url = new URL(value)
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return reject('only http and https addresses are supported')
  if (url.username !== '' || url.password !== '') return reject('address must not contain credentials')
  return url.href
}

export const importUrlSchema = z.string().trim().transform(toImportHref).brand<'ImportUrl'>()

export type ImportUrl = z.infer<typeof importUrlSchema>

/** Origin and path only, so query strings and fragments never reach the logs. */
export function urlForLog(url: ImportUrl): string {
  const parsed = new URL(url)
  return `${parsed.origin}${parsed.pathname}`
}
