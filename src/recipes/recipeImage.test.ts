import { describe, expect, it } from 'vitest'
import { parseImageId } from '../images/imageId'
import { parseCreateRecipeInput, parseUpdateRecipeInput } from './recipe'
import { rawRecipeInput } from '../testSupport/fixtures'

const TOKEN = '11111111-1111-4111-8111-111111111111'

describe('parseImageId', () => {
  it('accepts a lowercase v4 uuid', () => {
    expect(parseImageId(TOKEN)).toBe(TOKEN)
  })

  it.each([
    ['uppercase', 'AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA'],
    ['version 1', '11111111-1111-1111-8111-111111111111'],
    ['bad variant', '11111111-1111-4111-7111-111111111111'],
    ['path traversal', '../11111111-1111-4111-8111-111111111111'],
    ['with extension', `${TOKEN}.jpg`],
    ['trailing newline', `${TOKEN}\n`],
    ['empty', ''],
    ['number', 5],
  ])('rejects %s', (_name, value) => {
    expect(() => parseImageId(value)).toThrow()
  })
})

describe('recipe input pictures', () => {
  it('create accepts none and staged', () => {
    expect(parseCreateRecipeInput(rawRecipeInput(1, { image: { kind: 'none' } })).image).toEqual({ kind: 'none' })
    expect(parseCreateRecipeInput(rawRecipeInput(1, { image: { kind: 'staged', token: TOKEN } })).image).toEqual({ kind: 'staged', token: TOKEN })
  })

  it('create refuses keep and a missing image', () => {
    expect(() => parseCreateRecipeInput(rawRecipeInput(1, { image: { kind: 'keep' } }))).toThrow()
    const { image: _image, ...without } = rawRecipeInput(1)
    expect(() => parseCreateRecipeInput(without)).toThrow()
  })

  it('update accepts keep, none and staged', () => {
    for (const image of [{ kind: 'keep' }, { kind: 'none' }, { kind: 'staged', token: TOKEN }]) {
      expect(parseUpdateRecipeInput(rawRecipeInput(1, { image })).image).toEqual(image)
    }
  })

  it('refuses a staged picture without a token and an unknown kind', () => {
    expect(() => parseUpdateRecipeInput(rawRecipeInput(1, { image: { kind: 'staged' } }))).toThrow()
    expect(() => parseUpdateRecipeInput(rawRecipeInput(1, { image: { kind: 'set', imageId: TOKEN } }))).toThrow()
  })
})
