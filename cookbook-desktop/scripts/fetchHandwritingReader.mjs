import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { copyFile, link, mkdir, open, rename, rm, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'
import {
  archiveUrl,
  GGUF_MAGIC,
  modelFileUrl,
  platformIdOf,
  READER_MODEL_FILES,
  READER_PLATFORMS,
  vendorDownloadsFolder,
  vendorReaderFolder,
} from '../src/importing/handwriting/readerManifest.ts'

const projectRoot = join(dirname(fileURLToPath(import.meta.url)), '..')

function fail(message) {
  console.error(`reader:fetch: ${message}`)
  process.exit(1)
}

function targetPlatformId() {
  const flag = process.argv.indexOf('--platform')
  const id = flag === -1 ? platformIdOf(process.platform, process.arch) : process.argv[flag + 1]
  if (id === null || id === undefined || !Object.hasOwn(READER_PLATFORMS, id)) {
    fail(`no pinned reader for this platform; known platforms: ${Object.keys(READER_PLATFORMS).join(', ')}`)
  }
  return id
}

async function sizeOf(file) {
  try {
    const stats = await stat(file)
    return stats.isFile() ? stats.size : null
  } catch {
    return null
  }
}

async function sha256Of(file) {
  const hash = createHash('sha256')
  await pipeline(createReadStream(file), hash)
  return hash.digest('hex')
}

async function download(url, destination) {
  console.log(`downloading ${url}`)
  const response = await fetch(url, { redirect: 'follow' })
  if (!response.ok || response.body === null) fail(`download failed with status ${response.status}`)
  await pipeline(Readable.fromWeb(response.body), createWriteStream(destination))
}

/** Keeps a verified copy under its upstream name; a cached file whose sha256 matches is reused without any network request. */
async function verifiedDownload(downloads, name, url, sha256) {
  const file = join(downloads, name)
  if ((await sizeOf(file)) !== null && (await sha256Of(file)) === sha256) {
    console.log(`using cached ${name}`)
    return file
  }
  const partial = `${file}.part`
  await rm(partial, { force: true })
  await download(url, partial)
  if ((await sha256Of(partial)) !== sha256) {
    await rm(partial, { force: true })
    fail(`${name} does not match its pinned sha256`)
  }
  await rename(partial, file)
  return file
}

async function isComplete(folder, platform) {
  if ((await sizeOf(join(folder, platform.executable))) !== platform.executableBytes) return false
  for (const model of READER_MODEL_FILES) if ((await sizeOf(join(folder, model.name))) !== model.bytes) return false
  return true
}

async function hardLinkOrCopy(source, destination) {
  try {
    await link(source, destination)
  } catch {
    await copyFile(source, destination)
  }
}

async function startsWithMagic(file) {
  const handle = await open(file, 'r')
  try {
    const head = Buffer.alloc(GGUF_MAGIC.length)
    await handle.read(head, 0, head.length, 0)
    return head.toString('latin1') === GGUF_MAGIC
  } finally {
    await handle.close()
  }
}

function extract(archive, destination, stripComponents) {
  const result = spawnSync('tar', ['-xf', archive, '-C', destination, `--strip-components=${stripComponents}`], { stdio: 'inherit' })
  if (result.status !== 0) fail('tar could not extract the archive')
}

function smokeTest(executable) {
  try {
    execFileSync(executable, ['--version'], { stdio: 'pipe' })
  } catch (error) {
    fail(`the extracted reader does not start: ${error.message}`)
  }
}

const platformId = targetPlatformId()
const platform = READER_PLATFORMS[platformId]
const finalFolder = vendorReaderFolder(projectRoot, platformId)
const downloads = vendorDownloadsFolder(projectRoot)

if (await isComplete(finalFolder, platform)) {
  console.log(`reader for ${platformId} is already in place`)
  process.exit(0)
}

await mkdir(downloads, { recursive: true })
const archive = await verifiedDownload(downloads, platform.archive, archiveUrl(platform), platform.sha256)
const models = []
for (const model of READER_MODEL_FILES) models.push({ model, file: await verifiedDownload(downloads, model.name, modelFileUrl(model), model.sha256) })

const stagingFolder = `${finalFolder}.staging`
await rm(stagingFolder, { recursive: true, force: true })
await mkdir(stagingFolder, { recursive: true })
extract(archive, stagingFolder, platform.stripComponents)
for (const { model, file } of models) {
  await hardLinkOrCopy(file, join(stagingFolder, model.name))
  if (!(await startsWithMagic(join(stagingFolder, model.name)))) fail(`${model.name} is not a GGUF file`)
}
if (!(await isComplete(stagingFolder, platform))) fail('the extracted reader is missing files or has unexpected sizes')
if (platformId === platformIdOf(process.platform, process.arch)) smokeTest(join(stagingFolder, platform.executable))

await rm(finalFolder, { recursive: true, force: true })
await rename(stagingFolder, finalFolder)
console.log(`reader for ${platformId} is ready in ${finalFolder}`)
