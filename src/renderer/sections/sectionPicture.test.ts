import { describe, expect, it } from 'vitest'
import { sectionPicture } from './sectionPicture'

describe('sectionPicture', () => {
  it('prefers the section own picture', () => {
    expect(sectionPicture({ name: 'Breakfasts', imageUrl: 'own.jpg' })).toBe('own.jpg')
  })

  it('falls back to the bundled picture for a seeded section', () => {
    expect(sectionPicture({ name: 'Breakfasts', imageUrl: null })).toEqual(expect.any(String))
  })

  it('has no picture for a new section without one', () => {
    expect(sectionPicture({ name: 'Brunch', imageUrl: null })).toBeNull()
  })
})
