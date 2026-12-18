import { describe, expect, it } from 'vitest'
import { draftOf, readTextFixture } from '../../testSupport/pdfSupport'
import { parseRecipeText } from './parseRecipeText'

function parse(text: string) {
  return parseRecipeText(text)
}

describe('headings (criteria 1, 4)', () => {
  it('reads title, yield, total time, ingredients and instructions from a headed recipe', () => {
    const outcome = parse(readTextFixture('heading-variants.txt'))
    expect(outcome?.kind).toBe('complete')
    const draft = draftOf(outcome)
    expect(draft.title).toBe('Lemon Pancakes')
    expect(draft.yield).toBe('8 pancakes')
    expect(draft.totalTime).toBe('25 min')
    expect(draft.ingredients).toEqual(['1 cup flour', '1 cup milk', '1 egg', 'Zest of 1 lemon'])
  })

  it.each(['Ingredients', 'INGREDIENTS', 'ingredients:', 'What You Need', "What you'll need:", 'Ingredient List'])(
    'matches the ingredients heading %j as a whole line, case-insensitively, with or without a colon',
    (heading) => {
      const draft = draftOf(parse(`Soup\n${heading}\n1 onion\nMethod\nBoil the onion until soft.`))
      expect(draft.ingredients).toEqual(['1 onion'])
      expect(draft.instructions).toEqual(['Boil the onion until soft.'])
    },
  )

  it.each(['Instructions', 'DIRECTIONS', 'method:', 'Preparation', 'Steps', 'Procedure'])('matches the instructions heading %j', (heading) => {
    const draft = draftOf(parse(`Soup\nIngredients\n1 onion\n${heading}\nBoil the onion until soft.`))
    expect(draft.instructions).toEqual(['Boil the onion until soft.'])
  })

  it('does not treat a heading word inside a longer line as a heading', () => {
    const draft = draftOf(parse('Soup\nIngredients\n1 onion\nInstructions\nFollow the ingredients list and the method carefully.'))
    expect(draft.ingredients).toEqual(['1 onion'])
    expect(draft.instructions).toEqual(['Follow the ingredients list and the method carefully.'])
  })

  it('puts the Tips text in notes, without the heading', () => {
    const draft = draftOf(parse(readTextFixture('heading-variants.txt')))
    expect(draft.instructions).toHaveLength(2)
    expect(draft.notes).toBe('Rest the batter for ten minutes for fluffier pancakes.')
  })

  it('drops the Nutrition section', () => {
    const draft = draftOf(parse(readTextFixture('heading-variants.txt')))
    expect(JSON.stringify(draft)).not.toMatch(/Calories|Nutrition/)
  })

  it('drops Equipment and keeps the section after it', () => {
    const draft = draftOf(parse('Soup\nIngredients\n1 onion\nEquipment\nLarge pot\nWooden spoon\nInstructions\nBoil the onion until soft.'))
    expect(draft.ingredients).toEqual(['1 onion'])
    expect(draft.instructions).toEqual(['Boil the onion until soft.'])
  })

  it('puts Notes after the steps in notes', () => {
    const draft = draftOf(parse('Soup\nIngredients\n1 onion\nInstructions\nBoil the onion until soft.\nNotes\nKeeps three days in the fridge.'))
    expect(draft.instructions).toEqual(['Boil the onion until soft.'])
    expect(draft.notes).toBe('Keeps three days in the fridge.')
  })

  it('turns sub-headings into their own rows in ingredients and instructions', () => {
    const draft = draftOf(parse(readTextFixture('sub-headings.txt')))
    expect(draft.ingredients).toHaveLength(6)
    expect(draft.ingredients[0]).toMatch(/^for the cake:?$/i)
    expect(draft.ingredients[3]).toMatch(/^for the frosting:?$/i)
    expect(draft.instructions).toHaveLength(4)
    expect(draft.instructions[0]).toMatch(/^for the cake:?$/i)
  })
})

describe('markers and wrapping (criterion 3, A17, A18)', () => {
  it('strips 1., 1) and Step N markers and bullets', () => {
    const draft = draftOf(parse(readTextFixture('bullets-and-numbering.txt')))
    expect(draft.ingredients).toEqual(['2 cups mixed greens', '1 cucumber, sliced', '1/2 red onion, thinly sliced', '10 cherry tomatoes', '2 tbsp olive oil'])
    expect(draft.instructions).toEqual([
      'Wash and dry the greens.',
      'Toss everything in a large bowl.',
      'Dress with the oil and serve straight away.',
      'Season with salt and pepper.',
    ])
  })

  it('joins wrapped lines into one row and starts a new row at each marker', () => {
    const draft = draftOf(parse(readTextFixture('wrapped-steps.txt')))
    expect(draft.instructions).toEqual([
      'Rinse the beans well and pick over them for stones, then place them in the slow cooker with the onion and water.',
      'Cook on low for eight hours, stirring once or twice, until the beans are tender but still hold their shape.',
      'Season to taste with salt and serve hot.',
    ])
  })

  it('does not treat "1.5 cups milk" as a marker', () => {
    const draft = draftOf(parse('Soup\nIngredients\n1.5 cups milk\nInstructions\nHeat the milk.'))
    expect(draft.ingredients).toEqual(['1.5 cups milk'])
  })

  it('keeps a lone "350." line as text instead of stripping it as a marker', () => {
    const draft = draftOf(parse('Cake\nIngredients\n1 cup flour\nInstructions\n1. Bake the cake at\n350.\n2. Cool it.'))
    expect(draft.instructions).toContain('350.')
    expect(draft.instructions).toContain('Cool it.')
  })

  it('keeps "350." inside prose intact', () => {
    const draft = draftOf(parse('Cake\nIngredients\n1 cup flour\nInstructions\nPreheat the oven to 350. Then mix the flour.'))
    expect(draft.instructions).toEqual(['Preheat the oven to 350. Then mix the flour.'])
  })

  it('strips a marker from a numbered ingredient list and keeps the quantity', () => {
    const draft = draftOf(parse('Soup\nIngredients\n1. 2 cups flour\n2. 3 eggs\nInstructions\nMix.'))
    expect(draft.ingredients).toEqual(['2 cups flour', '3 eggs'])
  })

  it('keeps "<350" and "&" in plain text', () => {
    const draft = draftOf(parse(readTextFixture('less-than-symbol.txt')))
    expect(draft.instructions).toEqual(['Bake at <350 degrees until crisp & golden.'])
  })

  it('handles CRLF line endings', () => {
    const draft = draftOf(parse('Soup\r\nIngredients\r\n1 onion\r\nInstructions\r\nBoil it until soft.\r\n'))
    expect(draft.ingredients).toEqual(['1 onion'])
    expect(draft.instructions).toEqual(['Boil it until soft.'])
  })
})

describe('metadata (criterion 6, A20)', () => {
  it('keeps unicode and mixed-number quantities and sums prep and cook when total is absent', () => {
    const draft = draftOf(parse(readTextFixture('unicode-fractions.txt')))
    expect(draft.ingredients).toEqual(['½ cup warm milk', '1 ½ tsp yeast', '2¼ cups flour', '⅓ cup sugar', '¾ tsp salt', '1 1/2 tbsp butter'])
    expect(draft.yield).toMatch(/^(Serves )?12$/)
    expect(draft.totalTime).toBe('1 hr 55 min')
  })

  it('splits a line with several values, keeps a range as text, and keeps metadata out of the rows', () => {
    const draft = draftOf(parse(readTextFixture('metadata-lines.txt')))
    expect(draft.title).toBe('Quick Chili')
    expect(draft.yield).toMatch(/4-6|4–6/)
    expect(draft.totalTime).toBe('1 hr 30 min')
    expect(JSON.stringify([draft.ingredients, draft.instructions])).not.toMatch(/Serves|Prep|Cook|Yield/i)
  })

  it('combines a label alone on a line with the value line after it', () => {
    const draft = draftOf(parse(readTextFixture('metadata-label-alone.txt')))
    expect(draft.yield).toMatch(/^(Serves |Servings )?6$/)
    expect(draft.totalTime).toBe('1 hr')
    expect(draft.title).toBe('Rice Pudding')
    expect(draft.ingredients).toHaveLength(3)
  })

  it('reads several labelled values on one line, with "servings" as the unit of a number', () => {
    const draft = draftOf(parse('Soup\nPrep Time: 20 mins Cook Time: 50 mins Total Time: 1 hr 10 mins Servings: 6 servings\nIngredients\n1 onion\nInstructions\nBoil it until soft.'))
    expect(draft.totalTime).toBe('1 hr 10 min')
    expect(draft.yield).toBe('6 servings')
  })

  it('does not sum prep and cook when only one is present', () => {
    const draft = draftOf(parse('Soup\nPrep time: 10 min\nIngredients\n1 onion\nInstructions\nBoil it until soft.'))
    expect(draft.totalTime).toBe('')
  })

  it('prefers an explicit total time over prep plus cook', () => {
    const draft = draftOf(parse('Soup\nPrep time: 10 min\nCook time: 20 min\nTotal time: 45 min\nIngredients\n1 onion\nInstructions\nBoil it until soft.'))
    expect(draft.totalTime).toBe('45 min')
  })

  it('does not read "Cook on low" or "Total" mid-sentence as metadata', () => {
    const draft = draftOf(parse('Soup\nIngredients\n1 onion\nInstructions\nCook on low for eight hours until the onion is soft.'))
    expect(draft.instructions).toEqual(['Cook on low for eight hours until the onion is soft.'])
    expect(draft.totalTime).toBe('')
  })

  it('leaves a total time of an unparsable value empty rather than inventing one', () => {
    const draft = draftOf(parse('Soup\nTotal time: overnight\nIngredients\n1 onion\nInstructions\nBoil it until soft.'))
    expect(draft.totalTime === '' || draft.totalTime === 'overnight').toBe(true)
  })
})

describe('title (criterion 7, A21)', () => {
  it('uses the first line before the ingredients section, skipping metadata', () => {
    const draft = draftOf(parse('Serves 4\nBanana Bread\nIngredients\n3 bananas\nInstructions\nMash the bananas and bake.'))
    expect(draft.title).toBe('Banana Bread')
  })

  it('skips noise-table lines and urls before the title', () => {
    const draft = draftOf(parse('Print Recipe\nhttps://example.com/x\nBanana Bread\nIngredients\n3 bananas\nInstructions\nMash the bananas and bake.'))
    expect(draft.title).toBe('Banana Bread')
  })

  it('skips a title longer than 120 characters', () => {
    const long = 'A'.repeat(121)
    const draft = draftOf(parse(`${long}\nBanana Bread\nIngredients\n3 bananas\nInstructions\nMash the bananas and bake.`))
    expect(draft.title).toBe('Banana Bread')
  })

  it('is partial with title missing when nothing precedes the sections', () => {
    const outcome = parse('Ingredients\n3 bananas\nInstructions\nMash the bananas and bake.')
    expect(outcome).toMatchObject({ kind: 'partial', missing: ['title'] })
    expect(draftOf(outcome).title).toBe('')
  })

  it('drops intro paragraphs between the title and the first section', () => {
    const draft = draftOf(parse('Banana Bread\nThis is my grandmother\'s favourite loaf, moist and sweet.\nIngredients\n3 bananas\nInstructions\nMash the bananas and bake.'))
    expect(draft.title).toBe('Banana Bread')
    expect(JSON.stringify(draft)).not.toMatch(/grandmother/)
  })
})

describe('no headings (criterion 5, A19)', () => {
  it('classifies quantity lines as ingredients and numbered or sentence lines as instructions', () => {
    const outcome = parse(readTextFixture('no-headings.txt'))
    expect(outcome?.kind).toBe('complete')
    const draft = draftOf(outcome)
    expect(draft.title).toBe('Garlic Bread')
    expect(draft.ingredients).toEqual(['1 loaf French bread', '1/2 cup butter, softened', '4 cloves garlic, minced', '2 tbsp chopped parsley'])
    expect(draft.instructions).toEqual([
      'Preheat the oven to 400°F.',
      'Mix the butter, garlic and parsley, and spread it over the bread.',
      'Bake for 12 minutes until golden and crisp.',
    ])
  })

  it('ignores a line that is neither a quantity line nor sentence-like', () => {
    const draft = draftOf(parse('Garlic Bread\n1 loaf bread\nServe warm\nBake until golden.'))
    expect(JSON.stringify(draft)).not.toMatch(/Serve warm/)
  })

  it('does not call a long quantity line ending in a period an ingredient', () => {
    const draft = draftOf(parse('Bread\n2 cups flour\n350 degrees is the right temperature for baking the loaf until golden brown.'))
    expect(draft.ingredients).toEqual(['2 cups flour'])
    expect(draft.instructions).toHaveLength(1)
  })

  it('returns a partial outcome when only ingredients are found', () => {
    const outcome = parse('Bread\n2 cups flour\n1 tsp salt')
    expect(outcome).toMatchObject({ kind: 'partial', missing: ['instructions'] })
  })

  it('returns a partial outcome when only instructions are found', () => {
    const outcome = parse('Bread\nMix the flour and salt.\nBake until golden.')
    expect(outcome).toMatchObject({ kind: 'partial', missing: ['ingredients'] })
  })
})

describe('null results (A2)', () => {
  it.each(['', '   \n\n  ', 'hello'])('returns null for %j', (text) => {
    expect(parse(text)).toBeNull()
  })

  it('returns null for a plain note without ingredients or steps', () => {
    expect(parse(readTextFixture('not-a-recipe.txt'))).toBeNull()
  })

  it('returns null for headings with no content under them', () => {
    expect(parse('Ingredients\nInstructions\n')).toBeNull()
  })
})

describe('noise removal (A17)', () => {
  it('removes repeated headers, footers, page numbers, urls and print buttons across pages', () => {
    const draft = draftOf(parse(readTextFixture('headers-and-footers.txt')))
    expect(draft.title).toBe('Banana Bread')
    expect(draft.ingredients).toEqual(['3 ripe bananas', '2 cups flour'])
    expect(draft.instructions).toEqual(['Mash the bananas, stir in the flour and bake for one hour.'])
  })

  it('drops a page number line such as "Page 2 of 3"', () => {
    const draft = draftOf(parse('Soup\nIngredients\n1 onion\nPage 2 of 3\nInstructions\nBoil it until soft.'))
    expect(JSON.stringify(draft)).not.toMatch(/Page 2/)
  })
})

describe('multiple recipes and sections (A23)', () => {
  it('yields only the first recipe', () => {
    const draft = draftOf(parse(readTextFixture('two-recipes.txt')))
    expect(draft.title).toBe('Tomato Soup')
    expect(draft.ingredients).toEqual(['4 tomatoes', '1 onion'])
    expect(draft.instructions).toEqual(['Simmer the tomatoes and onion, then blend until smooth.'])
  })

  it('does not leave the second recipe title in the first recipe steps', () => {
    const draft = draftOf(parse(readTextFixture('two-recipes.txt')))
    expect(JSON.stringify(draft.instructions)).not.toMatch(/Grilled Cheese/)
  })

  it('treats a second ingredients heading before any instructions as a sub-heading row', () => {
    const draft = draftOf(parse('Cake\nIngredients\n2 cups flour\nIngredients\n1 cup sugar\nInstructions\nBake the cake until risen.'))
    expect(draft.ingredients).toHaveLength(3)
    expect(draft.ingredients[0]).toBe('2 cups flour')
    expect(draft.ingredients[1]).toMatch(/^ingredients:?$/i)
    expect(draft.ingredients[2]).toBe('1 cup sugar')
  })
})

describe('limits (decision RECIPE_LIMITS)', () => {
  it('cuts rows and row length to the save limits', () => {
    const rows = Array.from({ length: 600 }, (_, index) => `${index + 1} cups flour`).join('\n')
    const draft = draftOf(parse(`Big\nIngredients\n${rows}\nInstructions\n${'word '.repeat(5000).trim()}.`))
    expect(draft.ingredients.length).toBeLessThanOrEqual(500)
    expect(draft.instructions[0]?.length ?? 0).toBeLessThanOrEqual(5000)
  })
})

describe('adversarial inputs', () => {
  it('keeps an ingredient line without a quantity that starts in lower case as its own row', () => {
    const draft = draftOf(parse('Soup\nIngredients\n2 cups flour\nsalt, to taste\n1 egg\nInstructions\nMix.'))
    expect(draft.ingredients).toEqual(['2 cups flour', 'salt, to taste', '1 egg'])
  })

  it('keeps a lower-case ingredient after a quantity ingredient separate in a bulleted list', () => {
    const draft = draftOf(parse('Soup\nIngredients\n• 2 cups flour\n• olive oil, for frying\n• 1 egg\nInstructions\nMix.'))
    expect(draft.ingredients).toEqual(['2 cups flour', 'olive oil, for frying', '1 egg'])
  })

  it('joins a step that wraps across a page break', () => {
    const draft = draftOf(parse('Soup\nIngredients\n1 onion\nInstructions\nSimmer the onion in the broth until it is very\fsoft and then blend it until smooth.'))
    expect(draft.instructions).toEqual(['Simmer the onion in the broth until it is very soft and then blend it until smooth.'])
  })

  it('does not sum prep and cook when one of them is a range', () => {
    const draft = draftOf(parse('Soup\nPrep time: 10-15 min\nCook time: 20 min\nIngredients\n1 onion\nInstructions\nBoil it until soft.'))
    expect(draft.totalTime).toBe('')
  })

  it('sums prep and cook into the slice 2 duration format', () => {
    const draft = draftOf(parse('Soup\nPrep time: 40 min\nCook time: 50 min\nIngredients\n1 onion\nInstructions\nBoil it until soft.'))
    expect(draft.totalTime).toBe('1 hr 30 min')
  })

  it('takes a step labelled "Step 1" on its own line together with the text on the next line', () => {
    const draft = draftOf(parse('Soup\nIngredients\n1 onion\nInstructions\nStep 1\nChop the onion finely.\nStep 2\nBoil it until soft.'))
    expect(draft.instructions).toEqual(['Chop the onion finely.', 'Boil it until soft.'])
  })

  it('does not lose a step that merely starts with a number and a word', () => {
    const draft = draftOf(parse('Soup\nIngredients\n1 onion\nInstructions\n350 degrees is the right heat for this dish.\nBoil it until soft.'))
    expect(draft.instructions).toContain('350 degrees is the right heat for this dish.')
  })

  it('reads text with only a title and ingredients as a partial draft naming instructions', () => {
    expect(parse('Soup\nIngredients\n1 onion\n2 carrots')).toMatchObject({ kind: 'partial', missing: ['instructions'] })
  })

  it('keeps a heading-only variant "Ingredients" inside an ingredient row text intact', () => {
    const draft = draftOf(parse('Soup\nIngredients\n1 onion, see ingredients note\nInstructions\nBoil it until soft.'))
    expect(draft.ingredients).toEqual(['1 onion, see ingredients note'])
  })

  it('does not throw on control characters, zero-width characters and very long lines', () => {
    const text = `Soup\u200b\nIngredients\n1 onion\u0000\n${'x'.repeat(100_000)}\nInstructions\nBoil it until soft.`
    expect(() => parse(text)).not.toThrow()
  })
})
