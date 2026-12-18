/** Makes a switch over a tagged union fail to compile when a kind is not handled, and fail loudly at runtime if one slips through. */
export function assertNever(kind: string, value: never): never {
  throw new Error(`unhandled ${kind}: ${String(value)}`)
}
