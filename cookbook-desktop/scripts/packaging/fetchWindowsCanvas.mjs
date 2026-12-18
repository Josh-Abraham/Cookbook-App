import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const PACKAGE_NAME = '@napi-rs/canvas-win32-x64-msvc'

const projectRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

function fail(message) {
  console.error(`fetchWindowsCanvas: ${message}`)
  process.exit(1)
}

async function lockedEntry() {
  const lock = JSON.parse(await readFile(join(projectRoot, 'package-lock.json'), 'utf8'))
  const entry = lock.packages?.[`node_modules/${PACKAGE_NAME}`]
  if (entry === undefined || typeof entry.resolved !== 'string' || typeof entry.integrity !== 'string') {
    fail(`package-lock.json has no resolved URL and integrity for ${PACKAGE_NAME}`)
  }
  return entry
}

const entry = await lockedEntry()
if (!entry.integrity.startsWith('sha512-')) fail(`unsupported integrity format: ${entry.integrity.split('-')[0]}`)

console.log(`downloading ${entry.resolved}`)
const response = await fetch(entry.resolved, { redirect: 'follow' })
if (!response.ok) fail(`download failed with status ${response.status}`)
const tarball = Buffer.from(await response.arrayBuffer())

const actual = `sha512-${createHash('sha512').update(tarball).digest('base64')}`
if (actual !== entry.integrity) fail(`checksum mismatch: lockfile has ${entry.integrity}, download is ${actual}`)

const work = await mkdtemp(join(tmpdir(), 'canvas-win32-'))
try {
  const tarballFile = join(work, 'package.tgz')
  const unpacked = join(work, 'unpacked')
  await writeFile(tarballFile, tarball)
  await mkdir(unpacked)
  execFileSync('tar', ['-xzf', tarballFile, '-C', unpacked, '--strip-components=1'])

  const destination = join(projectRoot, 'node_modules', ...PACKAGE_NAME.split('/'))
  await rm(destination, { recursive: true, force: true })
  await mkdir(dirname(destination), { recursive: true })
  await rename(unpacked, destination)
  console.log(`unpacked ${PACKAGE_NAME} into ${destination}`)
} finally {
  await rm(work, { recursive: true, force: true })
}
