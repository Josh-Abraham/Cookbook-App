import { mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { imageFileName } from '../images/imageFiles'
import { createSingleFlight } from '../import/singleFlight'
import { PHOTO_JPEG, openTempCookbook, populate, snapshotTree } from '../testSupport/cookbookSupport'
import type { TestCookbook } from '../testSupport/cookbookSupport'
import { recipeInput } from '../testSupport/fixtures'
import { createCookbookExporter } from './exportCookbook'
import { liveCookbookPaths } from './cookbookPaths'

let cookbook: TestCookbook

beforeEach(() => {
  cookbook = openTempCookbook()
})
afterEach(() => {
  cookbook.close()
  cookbook.directory.remove()
})

function outsideFolder(): string {
  const folder = join(cookbook.directory.path, 'elsewhere')
  mkdirSync(folder, { recursive: true })
  return folder
}

describe('target inside the data folder', () => {
  it.each([
    ['directly in it', (userData: string) => join(userData, 'x.cookbook')],
    ['in a subfolder', (userData: string) => join(userData, 'before-import', 'x.cookbook')],
    ['reached through ..', (userData: string) => join(userData, 'sub', '..', 'x.cookbook')],
    ['with a trailing separator on the data folder', (userData: string) => `${userData}/x.cookbook`],
  ])('is refused when it is %s', async (_name, targetOf) => {
    const before = snapshotTree(cookbook.directory.path)
    await expect(cookbook.export(targetOf(cookbook.userData))).rejects.toMatchObject({
      code: 'COOKBOOK_EXPORT_TARGET_INVALID',
      userMessage: expect.stringContaining('Choose another place'),
    })
    expect(snapshotTree(cookbook.directory.path)).toEqual(before)
  })

  it('is refused when it reaches the data folder through a symbolic link', async () => {
    const link = join(cookbook.directory.path, 'link-to-data')
    symlinkSync(cookbook.userData, link)
    await expect(cookbook.export(join(link, 'x.cookbook'))).rejects.toMatchObject({ code: 'COOKBOOK_EXPORT_TARGET_INVALID' })
    expect(readdirSync(cookbook.userData)).not.toContain('x.cookbook')
  })

  it('is allowed in a sibling folder whose name starts with the data folder name', async () => {
    const sibling = join(cookbook.directory.path, 'userData-backup')
    mkdirSync(sibling)
    await expect(cookbook.export(join(sibling, 'x.cookbook'))).resolves.toMatchObject({ recipes: 0 })
  })

  it('is allowed in the parent folder', async () => {
    await expect(cookbook.export(join(cookbook.directory.path, 'x.cookbook'))).resolves.toMatchObject({ recipes: 0 })
  })
})

describe('placing the file', () => {
  it('replaces an existing file at the target with the new export', async () => {
    const target = join(outsideFolder(), 'x.cookbook')
    writeFileSync(target, 'old contents')
    populate(cookbook)
    await cookbook.export(target)
    expect(readFileSync(target).subarray(0, 15).toString()).toBe('SQLite format 3')
    expect(readdirSync(outsideFolder())).toEqual(['x.cookbook'])
  })

  // A folder where the picture file belongs makes the read fail after the export file was created.
  it('leaves an existing target and its folder untouched when the write fails midway, and no temporary file remains', async () => {
    const id = cookbook.addPicture(PHOTO_JPEG)
    cookbook.store.recipes.create(recipeInput(cookbook.store.categoryId('Mains'), { image: { kind: 'set', imageId: id } }))
    const stored = join(liveCookbookPaths(cookbook.userData).images, imageFileName(id))
    const target = join(outsideFolder(), 'x.cookbook')
    writeFileSync(target, 'previous good export')
    rmSync(stored)
    mkdirSync(stored)
    await expect(cookbook.export(target)).rejects.toBeInstanceOf(Error)
    expect(readFileSync(target, 'utf8')).toBe('previous good export')
    expect(readdirSync(outsideFolder())).toEqual(['x.cookbook'])
  })

  it('creates nothing when the target folder does not exist', async () => {
    const before = snapshotTree(cookbook.directory.path)
    await expect(cookbook.export(join(cookbook.directory.path, 'missing', 'x.cookbook'))).rejects.toBeInstanceOf(Error)
    expect(snapshotTree(cookbook.directory.path)).toEqual(before)
  })

  it('removes its temporary file when the rename fails because the target is a folder', async () => {
    const target = join(outsideFolder(), 'taken')
    mkdirSync(target)
    await expect(cookbook.export(target)).rejects.toBeInstanceOf(Error)
    expect(readdirSync(outsideFolder())).toEqual(['taken'])
  })

  it('removes the temporary file and its journal when the writer fails after creating them', async () => {
    const folder = outsideFolder()
    const exporter = createCookbookExporter({
      userData: cookbook.userData,
      guard: createSingleFlight(),
      newTemporaryName: () => 'fixed',
      writeFile: (path) => {
        writeFileSync(path, 'partial')
        writeFileSync(`${path}-journal`, 'partial')
        throw new Error('disk full')
      },
    })
    await expect(exporter(join(folder, 'x.cookbook'))).rejects.toThrow('disk full')
    expect(readdirSync(folder)).toEqual([])
  })

  it('writes to a temporary name beside the target, not to the target itself, until it is complete', async () => {
    const folder = outsideFolder()
    const seen: string[] = []
    const exporter = createCookbookExporter({
      userData: cookbook.userData,
      guard: createSingleFlight(),
      newTemporaryName: () => 'tmp-name',
      writeFile: (path) => {
        writeFileSync(path, 'x')
        seen.push(...readdirSync(folder))
        return { recipes: 0, pictures: 0, missingPictures: 0 }
      },
    })
    await exporter(join(folder, 'x.cookbook'))
    expect(seen).toHaveLength(1)
    expect(seen[0]).not.toBe('x.cookbook')
    expect(seen[0]).toContain('x.cookbook')
    expect(readdirSync(folder)).toEqual(['x.cookbook'])
  })
})
