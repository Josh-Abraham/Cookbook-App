import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PHOTO_JPEG, newUserData, openCookbookIn, populate, snapshotTree } from '../testSupport/cookbookSupport'
import type { TestCookbook } from '../testSupport/cookbookSupport'
import { capturingLogger, makeTempDirectory, recipeInput } from '../testSupport/fixtures'
import type { CapturingLogger, TempDirectory } from '../testSupport/fixtures'
import { applyPendingImport } from './applyPendingImport'
import { liveCookbookPaths, pendingImportPaths } from './cookbookPaths'

const NOW = new Date('2026-03-04T05:06:07.089Z')

let workspace: TempDirectory
let live: TestCookbook
let userData: string
let logger: CapturingLogger
let directories: TempDirectory[]
let oldFiles: Map<string, string>
let newFiles: Map<string, string>

function tracked(directory: TempDirectory): TempDirectory {
  directories.push(directory)
  return directory
}

function apply(now: () => Date = () => NOW) {
  return applyPendingImport({ userData, now, logger })
}

function writeSidecars(): void {
  const { database } = liveCookbookPaths(userData)
  for (const suffix of ['-journal', '-wal', '-shm']) writeFileSync(`${database}${suffix}`, `old ${suffix}`)
}

/** A live cookbook with sidecars, a staged picture, plus a complete pending import built from another cookbook's export. */
async function prepare(): Promise<void> {
  live = openCookbookIn(tracked(newUserData()))
  userData = live.userData
  live.store.recipes.create(recipeInput(live.store.categoryId('Mains'), { title: 'Old recipe', image: { kind: 'set', imageId: live.addPicture(PHOTO_JPEG) } }))
  live.putPicture('staged', PHOTO_JPEG)
  const sourceCookbook = openCookbookIn(tracked(newUserData()))
  populate(sourceCookbook)
  const source = join(workspace.path, 'new.cookbook')
  await sourceCookbook.export(source)
  sourceCookbook.close()
  await live.import(source)
  live.close()
  writeSidecars()
  const pending = pendingImportPaths(userData)
  const pendingFiles = snapshotTree(pending.folder)
  newFiles = new Map([...pendingFiles].filter(([path]) => path === 'cookbook.db' || path.startsWith('images')))
  const all = snapshotTree(userData)
  oldFiles = new Map([...all].filter(([path]) => !path.startsWith('pending-import')))
}

beforeEach(() => {
  workspace = makeTempDirectory()
  directories = []
  logger = capturingLogger()
})
afterEach(() => {
  workspace.remove()
  for (const directory of directories) directory.remove()
})

function safetyFiles(): Map<string, string> {
  const merged = new Map<string, string>()
  const root = liveCookbookPaths(userData).beforeImport
  if (!existsSync(root)) return merged
  const all = snapshotTree(root)
  for (const [path, hash] of all) {
    const rest = path.split('/').slice(1).join('/')
    if (rest !== '' && hash !== 'dir') merged.set(rest, hash)
  }
  return merged
}

function expectOldFilesSafe(): void {
  const safe = safetyFiles()
  for (const [path, hash] of oldFiles) {
    if (hash === 'dir') continue
    expect(safe.get(path), path).toBe(hash)
  }
}

function expectNewFilesLive(): void {
  const now = snapshotTree(userData)
  const liveNow = new Map([...now].filter(([path]) => path === 'cookbook.db' || (path.startsWith('images') && path !== 'images/staged')))
  const expected = new Map([...newFiles].filter(([path]) => path !== 'images'))
  expect(liveNow.get('cookbook.db')).toBe(expected.get('cookbook.db'))
  expect([...liveNow.keys()].filter((path) => path.startsWith('images/')).sort()).toEqual([...expected.keys()].filter((path) => path.startsWith('images/')).sort())
  for (const [path, hash] of expected) expect(liveNow.get(path), path).toBe(hash)
  expect(existsSync(join(userData, 'images', 'staged'))).toBe(false)
  for (const suffix of ['-journal', '-wal', '-shm']) expect(existsSync(join(userData, `cookbook.db${suffix}`))).toBe(false)
  expect(existsSync(pendingImportPaths(userData).folder)).toBe(false)
}

describe('no pending import', () => {
  it('does nothing', async () => {
    const empty = tracked(newUserData())
    userData = join(empty.path, 'userData')
    expect(await apply()).toBe('none')
    expect(readdirSync(userData)).toEqual([])
  })
})

describe('an incomplete pending import', () => {
  it('is deleted and the live cookbook stays', async () => {
    await prepare()
    rmSync(pendingImportPaths(userData).complete)
    expect(await apply()).toBe('discarded')
    expect(existsSync(pendingImportPaths(userData).folder)).toBe(false)
    const after = snapshotTree(userData)
    for (const [path, hash] of oldFiles) expect(after.get(path), path).toBe(hash)
    expect(logger.entries.filter((entry) => entry.level === 'warn')).toHaveLength(1)
    expect(existsSync(liveCookbookPaths(userData).beforeImport)).toBe(false)
  })
})

describe('a complete pending import', () => {
  it('replaces the database and pictures and keeps every old file in a timestamped safety folder', async () => {
    await prepare()
    expect(await apply()).toBe('applied')
    expectNewFilesLive()
    expectOldFilesSafe()
    const folders = readdirSync(liveCookbookPaths(userData).beforeImport)
    expect(folders).toHaveLength(1)
    expect(folders[0]).toMatch(/^[0-9A-Za-z_-]+$/)
    expect(folders[0]).toContain('2026-03-04')
    expect(folders[0]).not.toMatch(/[:<>"/\\|?*.]/)
  })

  it('keeps the staged picture and all three sidecar files in the safety copy', async () => {
    await prepare()
    await apply()
    const safe = [...safetyFiles().keys()]
    expect(safe.filter((path) => path.startsWith('images/staged/'))).toHaveLength(1)
    expect(safe).toEqual(expect.arrayContaining(['cookbook.db', 'cookbook.db-journal', 'cookbook.db-wal', 'cookbook.db-shm']))
  })

  it('logs once and never logs the user data path', async () => {
    await prepare()
    await apply()
    expect(logger.entries).toHaveLength(1)
    expect(JSON.stringify(logger.entries)).not.toContain(userData)
  })

  it('does nothing when run again after it finished', async () => {
    await prepare()
    await apply()
    const after = snapshotTree(userData)
    expect(await apply(() => new Date('2030-01-01T00:00:00.000Z'))).toBe('none')
    expect(snapshotTree(userData)).toEqual(after)
  })

  it('applies onto a data folder with no live cookbook at all', async () => {
    await prepare()
    for (const [path, hash] of oldFiles) {
      if (hash !== 'dir' && !path.startsWith('before-import')) rmSync(join(userData, path), { force: true })
    }
    expect(await apply()).toBe('applied')
    expectNewFilesLive()
  })

  it('applies onto a live cookbook that has a database but no pictures folder', async () => {
    await prepare()
    rmSync(liveCookbookPaths(userData).images, { recursive: true })
    expect(await apply()).toBe('applied')
    expectNewFilesLive()
  })

  it('applies a pending import that has no pictures', async () => {
    await prepare()
    rmSync(pendingImportPaths(userData).images, { recursive: true })
    newFiles = new Map([...newFiles].filter(([path]) => !path.startsWith('images')))
    expect(await apply()).toBe('applied')
    expect(existsSync(join(userData, 'cookbook.db'))).toBe(true)
    expect(existsSync(pendingImportPaths(userData).folder)).toBe(false)
  })

  it('moves a second import into its own safety folder and keeps the first', async () => {
    await prepare()
    await apply(() => new Date('2026-03-04T05:06:07.000Z'))
    const firstNew = snapshotTree(userData)
    const next = openCookbookIn(live.directory)
    const source = join(workspace.path, 'second.cookbook')
    await next.export(source)
    await next.import(source)
    next.close()
    await apply(() => new Date('2026-03-05T05:06:07.000Z'))
    const folders = readdirSync(liveCookbookPaths(userData).beforeImport)
    expect(folders).toHaveLength(2)
    expect(snapshotTree(join(liveCookbookPaths(userData).beforeImport, folders[0] ?? '')).get('cookbook.db')).toBe(oldFiles.get('cookbook.db'))
    expect(firstNew.get('cookbook.db')).toBeDefined()
  })

  it('keeps the pending import and the live files when the swap fails, and reports INTERNAL_ERROR', async () => {
    await prepare()
    writeFileSync(liveCookbookPaths(userData).beforeImport, 'a file where the safety folder should go')
    const before = snapshotTree(userData)
    await expect(apply()).rejects.toMatchObject({ code: 'INTERNAL_ERROR' })
    expect(snapshotTree(userData)).toEqual(before)
  })
})

describe('a swap interrupted by a crash is finished by the next launch', () => {
  interface SwapPaths {
    readonly live: ReturnType<typeof liveCookbookPaths>
    readonly pending: ReturnType<typeof pendingImportPaths>
    readonly safety: string
  }
  type Interruption = (paths: SwapPaths) => void
  const paths = (): SwapPaths => ({ live: liveCookbookPaths(userData), pending: pendingImportPaths(userData), safety: join(liveCookbookPaths(userData).beforeImport, 'crashed') })

  const moveToSafety = (from: string, name: string): void => {
    const { safety } = paths()
    mkdirSync(safety, { recursive: true })
    renameSync(from, join(safety, name))
  }

  const interruptions: ReadonlyArray<readonly [string, Interruption]> = [
    ['after the database moved out', ({ live: l }) => moveToSafety(l.database, 'cookbook.db')],
    [
      'after the database and the journal moved out',
      ({ live: l }) => {
        moveToSafety(l.database, 'cookbook.db')
        moveToSafety(`${l.database}-journal`, 'cookbook.db-journal')
      },
    ],
    [
      'after the database and every sidecar moved out',
      ({ live: l }) => {
        moveToSafety(l.database, 'cookbook.db')
        for (const suffix of ['-journal', '-wal', '-shm']) moveToSafety(`${l.database}${suffix}`, `cookbook.db${suffix}`)
      },
    ],
    [
      'after all live files moved out but before the marker was written',
      ({ live: l }) => {
        moveToSafety(l.database, 'cookbook.db')
        for (const suffix of ['-journal', '-wal', '-shm']) moveToSafety(`${l.database}${suffix}`, `cookbook.db${suffix}`)
        moveToSafety(l.images, 'images')
      },
    ],
    [
      'after the marker was written',
      ({ live: l, pending: p }) => {
        moveToSafety(l.database, 'cookbook.db')
        for (const suffix of ['-journal', '-wal', '-shm']) moveToSafety(`${l.database}${suffix}`, `cookbook.db${suffix}`)
        moveToSafety(l.images, 'images')
        writeFileSync(p.liveMoved, 'live files moved')
      },
    ],
    [
      'after the new pictures moved into place',
      ({ live: l, pending: p }) => {
        moveToSafety(l.database, 'cookbook.db')
        for (const suffix of ['-journal', '-wal', '-shm']) moveToSafety(`${l.database}${suffix}`, `cookbook.db${suffix}`)
        moveToSafety(l.images, 'images')
        writeFileSync(p.liveMoved, 'live files moved')
        renameSync(p.images, l.images)
      },
    ],
    [
      'after the new database moved into place, before pending-import was deleted',
      ({ live: l, pending: p }) => {
        moveToSafety(l.database, 'cookbook.db')
        for (const suffix of ['-journal', '-wal', '-shm']) moveToSafety(`${l.database}${suffix}`, `cookbook.db${suffix}`)
        moveToSafety(l.images, 'images')
        writeFileSync(p.liveMoved, 'live files moved')
        renameSync(p.images, l.images)
        renameSync(p.database, l.database)
      },
    ],
  ]

  it.each(interruptions)('%s', async (_name, interrupt) => {
    await prepare()
    interrupt(paths())
    expect(await apply(() => new Date('2026-04-05T06:07:08.000Z'))).toBe('applied')
    expectNewFilesLive()
    expectOldFilesSafe()
  })

  it('never moves the new files out again when the marker exists and the new files are already in place', async () => {
    await prepare()
    const { live: l, pending: p } = paths()
    moveToSafety(l.database, 'cookbook.db')
    for (const suffix of ['-journal', '-wal', '-shm']) moveToSafety(`${l.database}${suffix}`, `cookbook.db${suffix}`)
    moveToSafety(l.images, 'images')
    writeFileSync(p.liveMoved, 'live files moved')
    renameSync(p.images, l.images)
    renameSync(p.database, l.database)
    await apply()
    await apply()
    expectNewFilesLive()
    const safe = [...safetyFiles().keys()]
    expect(safe.some((path) => path.startsWith('images/') && newFiles.has(path))).toBe(false)
  })
})
