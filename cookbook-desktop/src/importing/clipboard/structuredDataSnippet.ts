export interface SnippetLimits {
  readonly maxBlockChars: number
  readonly maxPayloadChars: number
  readonly maxPageTextChars: number
}

export const SNIPPET_LIMITS: SnippetLimits = { maxBlockChars: 1_000_000, maxPayloadChars: 2_000_000, maxPageTextChars: 100_000 }

export interface PickedBlocks {
  readonly blocks: string[]
  readonly tooLarge: boolean
}

/**
 * Keeps the JSON-LD block texts that parse and contain a Recipe, within the size caps.
 * Self-contained on purpose: its source text is shipped to the bookmarklet.
 */
export function pickRecipeBlocks(texts: readonly string[], limits: SnippetLimits): PickedBlocks {
  const hasRecipe = (node: unknown, depth: number): boolean => {
    if (depth > 10 || typeof node !== 'object' || node === null) return false
    if (Array.isArray(node)) return node.some((item) => hasRecipe(item, depth + 1))
    if ('@type' in node) {
      const type = node['@type']
      if (type === 'Recipe' || (Array.isArray(type) && type.includes('Recipe'))) return true
    }
    return '@graph' in node && hasRecipe(node['@graph'], depth + 1)
  }

  const blocks: string[] = []
  let total = 0
  let tooLarge = false
  for (const text of texts) {
    let parsed: unknown
    try {
      parsed = JSON.parse(text)
    } catch {
      continue
    }
    if (!hasRecipe(parsed, 0)) continue
    if (text.length > limits.maxBlockChars || total + text.length > limits.maxPayloadChars) {
      tooLarge = true
      continue
    }
    blocks.push(text)
    total += text.length
  }
  return { blocks, tooLarge }
}

function oneLine(source: string): string {
  return source.replace(/\s*\n\s*/g, ' ')
}

export const BOOKMARKLET_MESSAGES = {
  copied: 'Recipe copied. Switch to Cookbook and click Paste.',
  noRecipe: 'No recipe found on this page.',
  tooLarge: 'This recipe is too large to copy.',
  copyFailedPrefix: 'Could not copy: ',
} as const

/** A `javascript:` URL: one expression, no comments, no characters a browser would re-encode. */
export function bookmarkletUrl(): string {
  return `javascript:${oneLine(`(function (pick, limits, messages) {
    var texts = Array.from(document.querySelectorAll('script[type="application/ld+json"]')).map(function (node) { return node.textContent || '' });
    var picked = pick(texts, limits);
    if (picked.blocks.length === 0) { alert(picked.tooLarge ? messages.tooLarge : messages.noRecipe); return; }
    var pageText = ((document.body && document.body.innerText) || '').slice(0, limits.maxPageTextChars);
    var payload = JSON.stringify({ blocks: picked.blocks, pageText: pageText });
    if (payload.length > limits.maxPayloadChars) payload = JSON.stringify({ blocks: picked.blocks, pageText: '' });
    if (payload.length > limits.maxPayloadChars) { alert(messages.tooLarge); return; }
    Promise.resolve().then(function () { return navigator.clipboard.writeText(payload); }).then(
      function () { alert(messages.copied); },
      function (reason) { alert(messages.copyFailedPrefix + (reason && reason.message ? reason.message : reason)); }
    );
  })(${pickRecipeBlocks.toString()}, ${JSON.stringify(SNIPPET_LIMITS)}, ${JSON.stringify(BOOKMARKLET_MESSAGES)})`)}`
}
