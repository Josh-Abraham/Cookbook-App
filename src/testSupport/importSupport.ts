import { readFileSync } from 'node:fs'
import type { Clipboard } from '../importing/clipboard/clipboardPort'
import { SNIPPET_LIMITS, pickRecipeBlocks } from '../importing/clipboard/structuredDataSnippet'

export function readImportFixture(name: string): string {
  return readFileSync(new URL(`../importing/fixtures/${name}`, import.meta.url), 'utf8')
}

/** The recipe JSON-LD blocks a saved HTML page carries, picked by the same DOM-free core the bookmarklet uses. */
export function recipeBlocksOfHtml(html: string): string[] {
  const scripts = [...html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].map((match) => match[1] ?? '')
  return pickRecipeBlocks(scripts, SNIPPET_LIMITS).blocks
}

export function recipeNode(overrides: Readonly<Record<string, unknown>> = {}): Record<string, unknown> {
  return {
    '@type': 'Recipe',
    name: 'Test Soup',
    recipeIngredient: ['1 egg'],
    recipeInstructions: 'Boil.',
    ...overrides,
  }
}

export function jsonLd(node: unknown): string {
  return JSON.stringify(node)
}

export function recipeBlock(overrides: Readonly<Record<string, unknown>> = {}): string {
  return jsonLd(recipeNode(overrides))
}

export interface Deferred<Value> {
  readonly promise: Promise<Value>
  resolve(value: Value): void
  reject(reason: unknown): void
}

export function deferred<Value>(): Deferred<Value> {
  let resolve: (value: Value) => void = () => undefined
  let reject: (reason: unknown) => void = () => undefined
  const promise = new Promise<Value>((promiseResolve, promiseReject) => {
    resolve = promiseResolve
    reject = promiseReject
  })
  return { promise, resolve, reject }
}

export type Settled<Value> = { readonly ok: true; readonly value: Value } | { readonly ok: false; readonly error: unknown }

/** Watches a promise without making a rejection unhandled; settled() is undefined while it is pending. */
export function track<Value>(promise: Promise<Value>): { settled(): Settled<Value> | undefined } {
  let outcome: Settled<Value> | undefined
  promise.then(
    (value) => {
      outcome = { ok: true, value }
    },
    (error: unknown) => {
      outcome = { ok: false, error }
    },
  )
  return { settled: () => outcome }
}

export function stubClipboard(initialText = ''): Clipboard & { text: string; readonly writes: string[] } {
  const writes: string[] = []
  const clipboard = {
    text: initialText,
    writes,
    readText: () => Promise.resolve(clipboard.text),
    writeText: (text: string) => {
      clipboard.writes.push(text)
      clipboard.text = text
      return Promise.resolve()
    },
  }
  return clipboard
}
