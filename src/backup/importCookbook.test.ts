import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createSingleFlight } from '../import/singleFlight'
import { openTempCookbook, populate, snapshotTree } from '../testSupport/cookbookSupport'
import type { TestCookbook } from '../testSupport/cookbookSupport'
import { pendingImportPaths } from './cookbookPaths'
import type { CookbookFileRestorer } from './cookbookPorts'
import { createCookbookImporter } from './importCookbook'

let cookbook: TestCookbook

beforeEach(() => {
  cookbook = openTempCookbook()
})
afterEach(() => {
  cookbook.close()
  cookbook.directory.remove()
})

const SUMMARY = { recipes: 3, pictures: 1, droppedPictures: 0 }

function importerWith(restore: CookbookFileRestorer, guard = createSingleFlight()) {
  return createCookbookImporter({ userData: cookbook.userData, guard, restore })
}

function leaveStalePending(): void {
  const pending = pendingImportPaths(cookbook.userData)
  mkdirSync(join(pending.images), { recursive: true })
  writeFileSync(join(pending.images, 'stale.jpg'), 'stale')
  writeFileSync(pending.database, 'stale db')
  writeFileSync(pending.complete, 'complete')
  writeFileSync(pending.liveMoved, 'live files moved')
}

describe('building pending-import', () => {
  it('deletes a stale pending-import, including its complete and live-moved markers, before the build starts', async () => {
    leaveStalePending()
    const pending = pendingImportPaths(cookbook.userData)
    let seenAtRestore: string[] = []
    await importerWith((request) => {
      seenAtRestore = readdirSync(pending.folder)
      expect(request.databasePath).toBe(pending.database)
      expect(request.imagesFolder).toBe(pending.images)
      return SUMMARY
    })('source.cookbook')
    expect(seenAtRestore).toEqual(['images'])
    expect(readdirSync(pending.images)).toEqual([])
    expect(existsSync(pending.liveMoved)).toBe(false)
  })

  it('writes the complete marker only after the restore finished, and returns its summary', async () => {
    const pending = pendingImportPaths(cookbook.userData)
    let completeDuringRestore = true
    const summary = await importerWith(() => {
      completeDuringRestore = existsSync(pending.complete)
      return SUMMARY
    })('source.cookbook')
    expect(completeDuringRestore).toBe(false)
    expect(existsSync(pending.complete)).toBe(true)
    expect(summary).toEqual(SUMMARY)
  })

  it('passes the chosen source path to the restore', async () => {
    let received = ''
    await importerWith((request) => {
      received = request.sourcePath
      return SUMMARY
    })('/chosen/place/x.cookbook')
    expect(received).toBe('/chosen/place/x.cookbook')
  })

  it('removes pending-import entirely, with no complete marker, when the restore fails, and rethrows the failure', async () => {
    const failure = new Error('boom')
    await expect(
      importerWith((request) => {
        writeFileSync(request.databasePath, 'half built')
        writeFileSync(join(request.imagesFolder, 'a.jpg'), 'x')
        throw failure
      })('source.cookbook'),
    ).rejects.toBe(failure)
    expect(readdirSync(cookbook.userData)).not.toContain('pending-import')
  })

  it('removes a stale pending-import even when the new restore fails', async () => {
    leaveStalePending()
    await expect(
      importerWith(() => {
        throw new Error('boom')
      })('source.cookbook'),
    ).rejects.toThrow('boom')
    expect(readdirSync(cookbook.userData)).not.toContain('pending-import')
  })

  it('leaves exactly the database, the pictures folder and the complete marker in pending-import, with no journal', async () => {
    populate(cookbook)
    const source = join(cookbook.directory.path, 'x.cookbook')
    await cookbook.export(source)
    await cookbook.import(source)
    expect(readdirSync(pendingImportPaths(cookbook.userData).folder).sort()).toEqual(['complete', 'cookbook.db', 'images'])
  })

  it('leaves the live database, the pictures and before-import untouched on success', async () => {
    populate(cookbook)
    mkdirSync(join(cookbook.userData, 'before-import', 'old'), { recursive: true })
    writeFileSync(join(cookbook.userData, 'before-import', 'old', 'cookbook.db'), 'older safety copy')
    const source = join(cookbook.directory.path, 'x.cookbook')
    await cookbook.export(source)
    const before = snapshotTree(cookbook.userData)
    await cookbook.import(source)
    const after = snapshotTree(cookbook.userData)
    for (const [path, hash] of before) expect(after.get(path)).toBe(hash)
    expect([...after.keys()].filter((path) => !before.has(path)).every((path) => path.startsWith('pending-import'))).toBe(true)
  })
})

describe('the single-flight guard', () => {
  it('reports IMPORT_BUSY and touches nothing, not even a stale pending-import, while another operation holds the guard', async () => {
    leaveStalePending()
    const guard = createSingleFlight()
    const release = guard.enter()
    const before = snapshotTree(cookbook.userData)
    await expect(importerWith(() => SUMMARY, guard)('source.cookbook')).rejects.toMatchObject({
      code: 'IMPORT_BUSY',
      userMessage: 'Cookbook is still busy. Try again in a few seconds.',
    })
    expect(snapshotTree(cookbook.userData)).toEqual(before)
    release()
  })

  it('releases the guard after a success and after a failure', async () => {
    const guard = createSingleFlight()
    await importerWith(() => SUMMARY, guard)('a')
    await expect(
      importerWith(() => {
        throw new Error('boom')
      }, guard)('b'),
    ).rejects.toThrow('boom')
    await expect(importerWith(() => SUMMARY, guard)('c')).resolves.toEqual(SUMMARY)
  })

  it('does not run the restore twice for two requests started together', async () => {
    let restores = 0
    const importer = importerWith(() => {
      restores += 1
      return SUMMARY
    })
    const [first, second] = await Promise.allSettled([importer('a'), importer('b')])
    expect(first.status).toBe('fulfilled')
    expect(second).toMatchObject({ status: 'rejected', reason: { code: 'IMPORT_BUSY' } })
    expect(restores).toBe(1)
    expect(readFileSync(pendingImportPaths(cookbook.userData).complete, 'utf8')).toBe('complete')
  })
})
