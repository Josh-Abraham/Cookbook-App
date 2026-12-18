import { describe, expect, it } from 'vitest'
import { RECIPE_LIMITS, parseCreateRecipeInput } from '../../recipes/recipe'
import type { ImportOutcome, RecipeDraft } from '../importOutcome'
import { jsonLd, readImportFixture, recipeBlock, recipeBlocksOfHtml, recipeNode } from '../../testSupport/importSupport'
import { extractRecipeDraft } from './extractRecipeDraft'
import { parseClipboardPayload } from './parseClipboardPayload'

function draftOf(outcome: ImportOutcome | null): RecipeDraft {
  if (outcome === null) throw new Error('expected an outcome')
  return outcome.draft
}

function completeDraft(overrides: Readonly<Record<string, unknown>>): RecipeDraft {
  const outcome = extractRecipeDraft([recipeBlock(overrides)])
  if (outcome?.kind !== 'complete') throw new Error(`expected complete, got ${outcome?.kind}`)
  return outcome.draft
}

function nestedSections(depth: number, leaf: string): unknown {
  let node: unknown = { '@type': 'HowToStep', text: leaf }
  for (let level = 0; level < depth; level += 1) {
    node = { '@type': 'HowToSection', name: `Level ${depth - level}`, itemListElement: [node] }
  }
  return node
}

describe('JSON-LD shapes (criterion 1)', () => {
  it('reads a plain Recipe object', () => {
    const outcome = extractRecipeDraft([
      recipeBlock({
        name: 'Pea Soup',
        totalTime: 'PT1H30M',
        recipeYield: '6 servings',
        recipeIngredient: ['1 lb ham', '2 carrots'],
        recipeInstructions: ['Chop.', 'Simmer.'],
      }),
    ])
    expect(outcome).toEqual({
      kind: 'complete',
      draft: {
        title: 'Pea Soup',
        totalTime: '1 hr 30 min',
        yield: '6 servings',
        ingredients: ['1 lb ham', '2 carrots'],
        instructions: ['Chop.', 'Simmer.'],
        notes: '',
      },
    })
  })

  it('reads a top-level array', () => {
    expect(draftOf(extractRecipeDraft([jsonLd([{ '@type': 'WebSite' }, recipeNode({ name: 'In array' })])])).title).toBe('In array')
  })

  it('reads a Recipe inside @graph next to other types', () => {
    const block = jsonLd({ '@context': 'https://schema.org', '@graph': [{ '@type': 'Article' }, recipeNode({ name: 'In graph' })] })
    expect(draftOf(extractRecipeDraft([block])).title).toBe('In graph')
  })

  it('reads a Recipe whose @type is an array', () => {
    expect(draftOf(extractRecipeDraft([recipeBlock({ '@type': ['Recipe', 'NewsArticle'], name: 'Typed' })])).title).toBe('Typed')
  })

  it('returns null when no block holds a Recipe', () => {
    expect(extractRecipeDraft([])).toBeNull()
    expect(extractRecipeDraft([jsonLd({ '@type': 'Article', name: 'x' }), jsonLd([]), jsonLd('Recipe'), jsonLd(null)])).toBeNull()
    expect(extractRecipeDraft([jsonLd({ '@type': ['Article'], description: 'a Recipe' })])).toBeNull()
  })

  it('takes the first complete Recipe when several are present', () => {
    const block = jsonLd({ '@graph': [recipeNode({ name: 'First' }), recipeNode({ name: 'Second' })] })
    expect(draftOf(extractRecipeDraft([block])).title).toBe('First')
  })

  it('prefers a later complete Recipe over an earlier partial one, in one block and across blocks', () => {
    const partial = recipeNode({ name: 'Partial', recipeInstructions: undefined })
    const inOneBlock = extractRecipeDraft([jsonLd([partial, recipeNode({ name: 'Complete' })])])
    const acrossBlocks = extractRecipeDraft([jsonLd(partial), recipeBlock({ name: 'Complete' })])
    expect(inOneBlock).toMatchObject({ kind: 'complete', draft: { title: 'Complete' } })
    expect(acrossBlocks).toMatchObject({ kind: 'complete', draft: { title: 'Complete' } })
  })

  it('takes the first partial Recipe when none is complete', () => {
    const outcome = extractRecipeDraft([
      recipeBlock({ name: 'First partial', recipeInstructions: undefined }),
      recipeBlock({ name: 'Second partial', recipeIngredient: undefined }),
    ])
    expect(outcome).toMatchObject({ kind: 'partial', draft: { title: 'First partial' } })
  })

  it('skips a malformed block and still reads the others', () => {
    const outcome = extractRecipeDraft(['{not json', '', recipeBlock({ name: 'Good' })])
    expect(draftOf(outcome).title).toBe('Good')
  })

  it('skips a block nested so deeply it would overflow the stack and reads the next block', () => {
    const depth = 200_000
    const abyss = `${'['.repeat(depth)}${']'.repeat(depth)}`
    expect(draftOf(extractRecipeDraft([abyss, recipeBlock({ name: 'After the abyss' })])).title).toBe('After the abyss')
  })

  it('skips a deeply nested block even when it is the only one', () => {
    const depth = 200_000
    expect(extractRecipeDraft([`${'{"@graph":'.repeat(depth)}1${'}'.repeat(depth)}`])).toBeNull()
  })

  it('does not find a Recipe buried deeper than the nesting limit', () => {
    let node: unknown = recipeNode({ name: 'Buried' })
    for (let level = 0; level < 30; level += 1) node = { '@graph': [node] }
    expect(extractRecipeDraft([jsonLd(node)])).toBeNull()
  })
})

describe('real pages (criterion 1)', () => {
  it.each(['recipetineats.html', 'minimalistbaker.html', 'tasteofhome.html'])('%s yields a complete, clean draft', (name) => {
    const outcome = extractRecipeDraft(recipeBlocksOfHtml(readImportFixture(name)))
    if (outcome?.kind !== 'complete') throw new Error(`expected complete, got ${outcome?.kind}`)
    const { draft } = outcome
    expect(draft.title).not.toBe('')
    expect(draft.ingredients.length).toBeGreaterThan(0)
    expect(draft.instructions.length).toBeGreaterThan(0)
    for (const row of [draft.title, draft.totalTime, draft.yield, ...draft.ingredients, ...draft.instructions]) {
      expect(row).not.toMatch(/<\/?[a-z]/i)
      expect(row).not.toMatch(/&[a-z#0-9]+;/i)
      expect(row).not.toMatch(/\s{2}|^\s|\s$/)
    }
    expect(draft.ingredients).not.toContain('')
    expect(draft.instructions).not.toContain('')
  })

  it('the Canadian Living clipboard payload (old bare-array payload) gives 16 ingredients and 7 instruction rows with group names as prefixes', () => {
    const blocks: unknown = JSON.parse(readImportFixture('clipboard-canadianliving.json'))
    if (!Array.isArray(blocks) || !blocks.every((block): block is string => typeof block === 'string')) throw new Error('bad fixture')
    const outcome = extractRecipeDraft(blocks)
    if (outcome?.kind !== 'complete') throw new Error(`expected complete, got ${outcome?.kind}`)
    const { draft } = outcome
    expect(draft.title).toBe('Québécois-Style Pea Soup')
    expect(draft.yield).toBe('6 servings')
    expect(draft.ingredients).toHaveLength(16)
    expect(draft.ingredients[0]).toBe('1 lb unsmoked ham hock')
    expect(draft.instructions).toHaveLength(7)
    expect(draft.instructions[0]).toMatch(/^General: /)
    expect(draft.instructions[5]).toContain('dice meat')
    expect(draft.instructions[6]).toMatch(/^Garlic Toasts: .*cut baguette into 12 slices/)
    expect(draft.instructions[1]).not.toMatch(/<\/?[a-z]/i)
  })
})

describe('instructions (criterion 3)', () => {
  it('splits a single string on newlines and drops empty rows', () => {
    expect(completeDraft({ recipeInstructions: 'Mix.\nFry.\n\n  \nServe.' }).instructions).toEqual(['Mix.', 'Fry.', 'Serve.'])
  })

  it('flattens an array of strings', () => {
    expect(completeDraft({ recipeInstructions: ['One.', 'Two.'] }).instructions).toEqual(['One.', 'Two.'])
  })

  it('flattens HowToStep objects in order', () => {
    const steps = [
      { '@type': 'HowToStep', text: 'One.' },
      { '@type': 'HowToStep', text: 'Two.' },
    ]
    expect(completeDraft({ recipeInstructions: steps }).instructions).toEqual(['One.', 'Two.'])
  })

  it('falls back to the step name when it has no text', () => {
    expect(completeDraft({ recipeInstructions: [{ '@type': 'HowToStep', name: 'Only a name.' }] }).instructions).toEqual(['Only a name.'])
  })

  it('flattens a mix of strings, steps and nested sections into one ordered list', () => {
    const instructions = [
      'Zero.',
      { '@type': 'HowToStep', text: 'One.' },
      { '@type': 'HowToSection', name: 'Part', itemListElement: [{ '@type': 'HowToStep', text: 'Two.' }, 'Three.'] },
    ]
    expect(completeDraft({ recipeInstructions: instructions }).instructions).toEqual(['Zero.', 'One.', 'Two.', 'Three.'])
  })

  it('strips tags, decodes entities and collapses whitespace in every text field', () => {
    const draft = completeDraft({
      name: '  <b>Mac</b> &amp;   Cheese ',
      recipeYield: '<i>4</i>   servings',
      recipeIngredient: ['<b>1 cup</b>   flour', '&lt;100 g sugar', '   ', '', 7],
      recipeInstructions: ['Heat  to&nbsp;350&deg;F.', '<p>Bake <em>well</em>.</p>'],
    })
    expect(draft.title).toBe('Mac & Cheese')
    expect(draft.yield).toBe('4 servings')
    expect(draft.ingredients).toEqual(['1 cup flour', '<100 g sugar'])
    expect(draft.instructions).toEqual(['Heat to 350°F.', 'Bake well.'])
  })

  it('collapses an ingredient note wrapped in doubled brackets, leaving single brackets alone', () => {
    const draft = completeDraft({
      recipeIngredient: ['2 oz bourbon ((I like a wheated one))', '1 orange (( for garnish ))', '1 can (14 oz) tomatoes'],
    })
    expect(draft.ingredients).toEqual(['2 oz bourbon (I like a wheated one)', '1 orange (for garnish)', '1 can (14 oz) tomatoes'])
  })

  it('treats a missing or malformed instructions value as no instructions', () => {
    for (const recipeInstructions of [undefined, null, 5, {}, [], '', '   ', [{ '@type': 'HowToStep' }]]) {
      const outcome = extractRecipeDraft([recipeBlock({ recipeInstructions })])
      expect(outcome).toMatchObject({ kind: 'partial', missing: ['instructions'] })
    }
  })

  it('keeps steps nested a few sections deep and drops those past the depth limit without failing', () => {
    expect(completeDraft({ recipeInstructions: nestedSections(3, 'Shallow step.') }).instructions).toContain('Shallow step.')
    const deep = extractRecipeDraft([recipeBlock({ recipeInstructions: [nestedSections(30, 'Too deep.'), 'Surface step.'] })])
    expect(draftOf(deep).instructions).toContain('Surface step.')
    expect(draftOf(deep).instructions).not.toContain('Too deep.')
  })
})

describe('sections (criterion 4, amendment R)', () => {
  const section = (name: string, ...steps: string[]) => ({
    '@type': 'HowToSection',
    name,
    itemListElement: steps.map((text) => ({ '@type': 'HowToStep', text })),
  })

  it('adds no prefix for a single section', () => {
    expect(completeDraft({ recipeInstructions: [section('Method', 'A.', 'B.')] }).instructions).toEqual(['A.', 'B.'])
  })

  it('prefixes only the first step of each named group when there are several', () => {
    const draft = completeDraft({ recipeInstructions: [section('General', 'A.'), section('Garlic Toasts', 'B.', 'C.')] })
    expect(draft.instructions).toEqual(['General: A.', 'Garlic Toasts: B.', 'C.'])
  })

  it('leaves the steps of a nameless group unprefixed', () => {
    const draft = completeDraft({ recipeInstructions: [section('', 'A.'), section('Second', 'B.')] })
    expect(draft.instructions).toEqual(['A.', 'B.'])
  })

  it('drops a group with no steps, so it neither counts as a group nor becomes a row', () => {
    const draft = completeDraft({ recipeInstructions: [section('Empty'), section('Soup', 'A.'), section('Croutons', 'B.')] })
    expect(draft.instructions).toEqual(['Soup: A.', 'Croutons: B.'])
    expect(completeDraft({ recipeInstructions: [section('Empty'), section('Soup', 'A.')] }).instructions).toEqual(['A.'])
  })

  it('leaves steps before the first group unprefixed', () => {
    const draft = completeDraft({ recipeInstructions: ['Zero.', section('Soup', 'A.'), section('Croutons', 'B.')] })
    expect(draft.instructions).toEqual(['Zero.', 'Soup: A.', 'Croutons: B.'])
  })
})

describe('page text (criteria 3, 4)', () => {
  it('takes the total time and servings from the page text when the JSON-LD has none, including label and value on separate lines', () => {
    const draft = draftOf(extractRecipeDraft([recipeBlock()], 'Soup\nTotal Time\n1 hr 10 mins\nServings\n6\nIngredients'))
    expect(draft.totalTime).toBe('1 hr 10 min')
    expect(draft.yield).toBe('Serves 6')
  })

  it('takes label and value on one line from the page text', () => {
    const draft = draftOf(extractRecipeDraft([recipeBlock()], 'Total Time: 45 mins\nServings: 4 servings'))
    expect(draft.totalTime).toBe('45 min')
    expect(draft.yield).toBe('4 servings')
  })

  it('lets a JSON-LD value win over the page text', () => {
    const draft = draftOf(extractRecipeDraft([recipeBlock({ totalTime: 'PT30M', recipeYield: '2 servings' })], 'Total Time: 3 hrs\nServings: 12'))
    expect(draft.totalTime).toBe('30 min')
    expect(draft.yield).toBe('2 servings')
  })

  it('fills only the field the JSON-LD lacks', () => {
    const draft = draftOf(extractRecipeDraft([recipeBlock({ totalTime: 'PT30M' })], 'Total Time: 3 hrs\nServings: 12'))
    expect(draft.totalTime).toBe('30 min')
    expect(draft.yield).toBe('Serves 12')
  })

  it('leaves them empty when neither the JSON-LD nor the page text states them', () => {
    const draft = draftOf(extractRecipeDraft([recipeBlock()], 'Just some words\nand more words'))
    expect([draft.totalTime, draft.yield]).toEqual(['', ''])
  })
})

describe('the pumpkin soup capture stand-in (criteria 3, 5, 6, 8)', () => {
  const { blocks, pageText } = parseClipboardPayload(readImportFixture('clipboard-pumpkin-sections.json'))

  it('keeps all three groups, with the page time and servings and no stray spaces', () => {
    const draft = draftOf(extractRecipeDraft(blocks, pageText))
    expect(draft.title).toBe('Roasted Pumpkin Soup')
    expect(draft.totalTime).toBe('1 hr 10 min')
    expect(draft.yield).toBe('Serves 6')
    expect(draft.ingredients).toContain('3 cloves garlic, smashed')
    expect(draft.instructions).toEqual([
      'Soup: Roast the pumpkin, garlic and onion with the oil until tender.',
      'Simmer with broth, then blend until smooth.',
      'Croutons: Fry the bread in oil until golden.',
      'Fried Sage: Crisp the sage leaves in a little oil, then scatter over the bowls.',
    ])
  })

  it('without page text, as from an older bookmarklet, still imports the rest', () => {
    const draft = draftOf(extractRecipeDraft(blocks))
    expect([draft.totalTime, draft.yield]).toEqual(['', ''])
    expect(draft.instructions).toHaveLength(4)
  })
})

describe('yield (criterion 5)', () => {
  it.each([
    ['a string', '6 servings', '6 servings'],
    ['a number, as servings', 4, 'Serves 4'],
    ['a bare number string, as servings', '12', 'Serves 12'],
    ['an array of strings', ['6 servings', '6'], '6 servings'],
    ['an array whose first entry is empty', ['', '   ', '8 slices'], '8 slices'],
    ['an array that starts with a number', [4, '4 servings'], 'Serves 4'],
    ['an empty array', [], ''],
    ['null', null, ''],
    ['an object', { value: 4 }, ''],
  ])('reads %s', (_name, recipeYield, expected) => {
    expect(completeDraft({ recipeYield }).yield).toBe(expected)
  })

  it('is empty when absent', () => {
    expect(completeDraft({ recipeYield: undefined }).yield).toBe('')
  })
})

describe('durations through the extractor (criterion 2)', () => {
  it('formats the total time', () => {
    expect(completeDraft({ totalTime: 'PT45M' }).totalTime).toBe('45 min')
  })

  it('sums prep and cook when total is missing or zero, and never throws on garbage', () => {
    expect(completeDraft({ totalTime: undefined, prepTime: 'PT10M', cookTime: 'PT20M' }).totalTime).toBe('30 min')
    expect(completeDraft({ totalTime: 'PT0M', prepTime: 'PT10M', cookTime: 'PT20M' }).totalTime).toBe('30 min')
    expect(completeDraft({ totalTime: 'garbage', prepTime: {}, cookTime: [] }).totalTime).toBe('')
  })
})

describe('partial outcomes (criterion 6, amendment S)', () => {
  it('names missing ingredients', () => {
    const outcome = extractRecipeDraft([recipeBlock({ recipeIngredient: undefined })])
    expect(outcome).toMatchObject({ kind: 'partial', missing: ['ingredients'], draft: { title: 'Test Soup', ingredients: [] } })
  })

  it('names missing instructions', () => {
    expect(extractRecipeDraft([recipeBlock({ recipeInstructions: undefined })])).toMatchObject({ kind: 'partial', missing: ['instructions'] })
  })

  it.each([undefined, '', '   ', '<br>', 5])('names a missing title (name %j)', (name) => {
    expect(extractRecipeDraft([recipeBlock({ name })])).toMatchObject({ kind: 'partial', missing: ['title'], draft: { title: '' } })
  })

  it('names everything missing at once and still returns what it has', () => {
    const outcome = extractRecipeDraft([jsonLd({ '@type': 'Recipe', totalTime: 'PT5M', recipeYield: '2' })])
    if (outcome?.kind !== 'partial') throw new Error('expected partial')
    expect([...outcome.missing].sort()).toEqual(['ingredients', 'instructions', 'title'])
    expect(outcome.draft).toMatchObject({ totalTime: '5 min', yield: 'Serves 2' })
  })
})

describe('size limits (amendment K)', () => {
  it('truncates instead of failing', () => {
    const rows = Array.from({ length: RECIPE_LIMITS.rows + 100 }, (_, index) => `step ${index}`)
    const draft = completeDraft({
      name: 'n'.repeat(RECIPE_LIMITS.titleChars + 50),
      totalTime: undefined,
      recipeYield: 'y'.repeat(RECIPE_LIMITS.yieldChars + 50),
      recipeIngredient: rows,
      recipeInstructions: [...rows.slice(0, -1), 'z'.repeat(RECIPE_LIMITS.rowChars + 500)],
    })
    expect(draft.title).toHaveLength(RECIPE_LIMITS.titleChars)
    expect(draft.yield).toHaveLength(RECIPE_LIMITS.yieldChars)
    expect(draft.ingredients).toHaveLength(RECIPE_LIMITS.rows)
    expect(draft.instructions).toHaveLength(RECIPE_LIMITS.rows)
  })

  it('truncates each row to the row limit and keeps exact-limit rows whole', () => {
    const exact = 'a'.repeat(RECIPE_LIMITS.rowChars)
    const draft = completeDraft({ recipeIngredient: [exact, `${exact}b`], recipeInstructions: [`${exact}b`] })
    expect(draft.ingredients).toEqual([exact, exact])
    expect(draft.instructions).toEqual([exact])
  })

  it('produces a draft the save boundary accepts, even from oversized input', () => {
    const rows = Array.from({ length: RECIPE_LIMITS.rows + 10 }, () => 'x'.repeat(RECIPE_LIMITS.rowChars + 10))
    const draft = completeDraft({ name: 'n'.repeat(RECIPE_LIMITS.titleChars + 10), recipeIngredient: rows, recipeInstructions: rows })
    expect(() => parseCreateRecipeInput({ ...draft, categoryId: 1, layout: 'sidebar', image: { kind: 'none' } })).not.toThrow()
  })

  it('keeps exactly-at-limit input unchanged', () => {
    const rows = Array.from({ length: RECIPE_LIMITS.rows }, (_, index) => `row ${index}`)
    const draft = completeDraft({ name: 't'.repeat(RECIPE_LIMITS.titleChars), recipeIngredient: rows, recipeInstructions: rows })
    expect(draft.title).toHaveLength(RECIPE_LIMITS.titleChars)
    expect(draft.ingredients).toEqual(rows)
  })
})
