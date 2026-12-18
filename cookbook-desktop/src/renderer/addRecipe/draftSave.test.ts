import { describe, expect, it } from 'vitest'
import { parseImageId } from '../../images'
import { parseCategoryId } from '../../recipes'
import { createInputOf, updateInputOf } from './draftSave'
import { blankDraft, newRow } from '../recipePage/recipeDraft'
import type { EditDraft } from '../recipePage/recipeDraft'

const token = parseImageId('22222222-2222-4222-8222-222222222222')

const base: EditDraft = {
  ...blankDraft(parseCategoryId(4)),
  title: 'Soup',
  layout: 'spread',
  ingredients: [newRow('water'), newRow(''), newRow('   '), newRow('salt')],
  instructions: [newRow(''), newRow('boil')],
}

describe('updateInputOf', () => {
  it('drops blank rows and carries layout and section', () => {
    const input = updateInputOf(base)
    expect(input.ingredients).toEqual(['water', 'salt'])
    expect(input.instructions).toEqual(['boil'])
    expect(input).toMatchObject({ layout: 'spread', categoryId: base.categoryId, title: 'Soup' })
  })

  it('sends keep, none or the staged token for the picture', () => {
    expect(updateInputOf({ ...base, picture: { kind: 'keep', imageUrl: 'u' } }).image).toEqual({ kind: 'keep' })
    expect(updateInputOf({ ...base, picture: { kind: 'none' } }).image).toEqual({ kind: 'none' })
    expect(updateInputOf({ ...base, picture: { kind: 'staged', token, imageUrl: 'u' } }).image).toEqual({ kind: 'staged', token })
  })
})

describe('createInputOf', () => {
  it('drops blank rows and carries layout and section', () => {
    const input = createInputOf(base)
    expect(input.ingredients).toEqual(['water', 'salt'])
    expect(input).toMatchObject({ layout: 'spread', categoryId: base.categoryId })
  })

  it('never says keep: a kept picture becomes none, a staged one is sent by token', () => {
    expect(createInputOf({ ...base, picture: { kind: 'keep', imageUrl: 'u' } }).image).toEqual({ kind: 'none' })
    expect(createInputOf({ ...base, picture: { kind: 'none' } }).image).toEqual({ kind: 'none' })
    expect(createInputOf({ ...base, picture: { kind: 'staged', token, imageUrl: 'u' } }).image).toEqual({ kind: 'staged', token })
  })
})
