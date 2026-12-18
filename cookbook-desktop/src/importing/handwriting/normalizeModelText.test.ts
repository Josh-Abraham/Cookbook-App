import { describe, expect, it } from 'vitest'
import { normalizeModelText } from './normalizeModelText'

describe('normalizeModelText LaTeX', () => {
  it.each([
    ['$\\textcircled{1}$ Mix the flour', '1. Mix the flour'],
    ['\\textcircled{12} Bake', '12. Bake'],
    ['$\\frac{1}{2}$ cup oil', '1/2 cup oil'],
    ['1 \\frac{3}{4} cups flour', '1 3/4 cups flour'],
    ['Bake at 375$^\\circ$F', 'Bake at 375°F'],
    ['Bake at 375^{\\circ}F', 'Bake at 375°F'],
    ['Bake at 375^\\circ F', 'Bake at 375° F'],
    ['$\\mathbf{2}$ cups sugar', '2 cups sugar'],
    ['$x_1$ cups', 'x_1 cups'],
  ])('turns %j into %j', (raw, expected) => {
    expect(normalizeModelText(raw)).toBe(expected)
  })

  it('keeps dollar amounts that are not math', () => {
    expect(normalizeModelText('Costs $2 and $3 in total')).toBe('Costs $2 and $3 in total')
  })

  it('keeps a lone dollar sign', () => {
    expect(normalizeModelText('Only $5')).toBe('Only $5')
  })

  it('does not join math across a line break', () => {
    expect(normalizeModelText('costs $2 \\\nand $3')).toBe('costs $2 \\\nand $3')
  })
})

describe('normalizeModelText markdown and html', () => {
  it('removes emphasis markers', () => {
    expect(normalizeModelText('**Ingredients**\n*2 eggs*\n__beaten__')).toBe('Ingredients\n2 eggs\nbeaten')
  })

  it('drops table separator rows and turns cell pipes into spaces', () => {
    const result = normalizeModelText('| Item | Qty |\n| --- | :---: |\n| flour | 4 cups |')
    expect(result).not.toContain('|')
    expect(result).not.toContain('---')
    expect(result.split('\n').map((line) => line.trim().split(/\s+/))).toEqual([['Item', 'Qty'], ['flour', '4', 'cups']])
  })

  it('drops a separator row without outer pipes', () => {
    expect(normalizeModelText('a | b\n--- | ---\nc | d').split('\n')).toHaveLength(2)
  })

  it.each([
    ['<b>bold</b> and <i>it</i>', 'bold and it'],
    ['<span class="x">text</span>', 'text'],
    ['<sup>2</sup><sub>3</sub><u>u</u><em>e</em><strong>s</strong>', '2' + '3' + 'ues'],
    ['<p>para</p><div>block</div>', 'parablock'],
    ['<B>upper</B>', 'upper'],
  ])('removes the known tags in %j', (raw, expected) => {
    expect(normalizeModelText(raw)).toBe(expected)
  })

  it('turns br tags into line breaks', () => {
    expect(normalizeModelText('one<br>two<br/>three<BR />four')).toBe('one\ntwo\nthree\nfour')
  })

  it('keeps text that only looks like a tag', () => {
    expect(normalizeModelText('Bake <30 min or >10 min')).toBe('Bake <30 min or >10 min')
    expect(normalizeModelText('use <custom> here')).toBe('use <custom> here')
  })

  it('does not treat a tag-prefixed word as a known tag', () => {
    expect(normalizeModelText('<bold>x</bold> <pre>y</pre>')).toBe('<bold>x</bold> <pre>y</pre>')
  })
})

describe('normalizeModelText plain text', () => {
  it('normalizes CRLF and CR to LF and trims the ends', () => {
    expect(normalizeModelText('\r\n a\r\nb\rc \r\n')).toBe('a\nb\nc')
  })

  it('leaves ordinary recipe text unchanged', () => {
    const text = '4 cups flour\n1/2 cup oil\nBake at 375° until golden.'
    expect(normalizeModelText(text)).toBe(text)
  })

  it('returns an empty string for empty or markup-only input', () => {
    expect(normalizeModelText('')).toBe('')
    expect(normalizeModelText('| --- |\n**')).toBe('')
  })

  it('is stable when run twice', () => {
    const once = normalizeModelText('$\\textcircled{1}$ **Mix** <b>well</b> | at 375$^\\circ$F')
    expect(normalizeModelText(once)).toBe(once)
  })
})

describe('normalizeModelText code fences', () => {
  it('turns the blank-page answer into an empty string', () => {
    expect(normalizeModelText('\n```markdown\n\n```\n\n\n')).toBe('')
  })

  it('keeps the lines between fences and drops the fence lines', () => {
    expect(normalizeModelText('```markdown\n4 cups flour\n1/2 cup oil\n```')).toBe('4 cups flour\n1/2 cup oil')
  })

  it('drops a bare fence and a fence with a language word', () => {
    expect(normalizeModelText('```\nBake\n```text\nCool')).toBe('Bake\nCool')
  })

  it('keeps a line that has backticks plus other text', () => {
    expect(normalizeModelText('Use the `big` pan\n```code here```')).toBe('Use the `big` pan\n```code here```')
  })
})
