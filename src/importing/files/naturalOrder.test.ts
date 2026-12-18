import { describe, expect, it } from 'vitest'
import { sortByNaturalName } from './naturalOrder'

const paths = (names: ReadonlyArray<string>) => names.map((path) => ({ path }))
const namesOf = (files: ReadonlyArray<{ readonly path: string }>) => files.map((file) => file.path)

describe('sortByNaturalName', () => {
  it('puts IMG_2 before IMG_10', () => {
    expect(namesOf(sortByNaturalName(paths(['/a/IMG_10.jpg', '/a/IMG_2.jpg', '/a/IMG_1.jpg'])))).toEqual(['/a/IMG_1.jpg', '/a/IMG_2.jpg', '/a/IMG_10.jpg'])
  })

  it('sorts by file name, not by folder, so photos from different folders stay in page order', () => {
    expect(namesOf(sortByNaturalName(paths(['/z/IMG_1.jpg', '/a/IMG_2.jpg'])))).toEqual(['/z/IMG_1.jpg', '/a/IMG_2.jpg'])
  })

  it('handles Windows separators', () => {
    expect(namesOf(sortByNaturalName(paths(['C:\\pics\\page 10.png', 'D:\\other\\page 9.png'])))).toEqual(['D:\\other\\page 9.png', 'C:\\pics\\page 10.png'])
  })

  it('does not change the list it was given', () => {
    const given = paths(['/a/b.jpg', '/a/a.jpg'])
    sortByNaturalName(given)
    expect(namesOf(given)).toEqual(['/a/b.jpg', '/a/a.jpg'])
  })

  it('keeps one file and no files as they are', () => {
    expect(sortByNaturalName([])).toEqual([])
    expect(sortByNaturalName(paths(['/a/x.png']))).toEqual(paths(['/a/x.png']))
  })

  it('sorts case-insensitively so IMG_2.JPG and img_10.jpg stay in page order', () => {
    expect(namesOf(sortByNaturalName(paths(['/a/img_10.jpg', '/a/IMG_2.JPG'])))).toEqual(['/a/IMG_2.JPG', '/a/img_10.jpg'])
  })
})
