import { join } from 'node:path'

export const READER_RELEASE = 'b13435'

export interface ReaderPlatform {
  readonly archive: string
  readonly sha256: string
  /** Leading folders dropped when extracting, so the executable lands directly in the reader folder. */
  readonly stripComponents: number
  readonly executable: string
  readonly executableBytes: number
}

export interface ReaderModelFile {
  readonly name: string
  readonly bytes: number
  readonly sha256: string
}

export const READER_PLATFORMS = {
  'darwin-arm64': {
    archive: `llama-${READER_RELEASE}-bin-macos-arm64.tar.gz`,
    sha256: 'b8fc9481304339d3cc5f65765c15a586ac23685a889e7f1c0d72a2e3218240b4',
    stripComponents: 1,
    executable: 'llama-mtmd-cli',
    executableBytes: 103_968,
  },
  'win32-x64': {
    archive: `llama-${READER_RELEASE}-bin-win-cpu-x64.zip`,
    sha256: '370cb8d2d0c1735a5fb83eec6d4a6916f39566b9fbb864baee9f0d409b47189c',
    stripComponents: 0,
    executable: 'llama-mtmd-cli.exe',
    executableBytes: 99_840,
  },
} as const satisfies Record<string, ReaderPlatform>

export type ReaderPlatformId = keyof typeof READER_PLATFORMS

export const READER_MODEL: ReaderModelFile = {
  name: 'GLM-OCR-Q8_0.gguf',
  bytes: 950_433_408,
  sha256: '45bc244a6446aff850521dc41f18bc8d7105ad5f0c2c8c28af04e7cc4f4d50b1',
}

export const READER_PROJECTOR: ReaderModelFile = {
  name: 'mmproj-GLM-OCR-Q8_0.gguf',
  bytes: 484_403_648,
  sha256: '9c4b58e33e316ed142eb5dcb41abec3844d3e6e5dc361ffb782c3fa9d175141f',
}

export const READER_MODEL_FILES: ReadonlyArray<ReaderModelFile> = [READER_MODEL, READER_PROJECTOR]

export const GGUF_MAGIC = 'GGUF'

const RUNTIME_BASE_URL = `https://github.com/ggml-org/llama.cpp/releases/download/${READER_RELEASE}`
const MODEL_BASE_URL = 'https://huggingface.co/ggml-org/GLM-OCR-GGUF/resolve/main'

export function archiveUrl(platform: ReaderPlatform): string {
  return `${RUNTIME_BASE_URL}/${platform.archive}`
}

export function modelFileUrl(file: ReaderModelFile): string {
  return `${MODEL_BASE_URL}/${file.name}`
}

function isPlatformId(id: string): id is ReaderPlatformId {
  return Object.hasOwn(READER_PLATFORMS, id)
}

export function platformIdOf(platform: string, arch: string): ReaderPlatformId | null {
  const id = `${platform}-${arch}`
  return isPlatformId(id) ? id : null
}

/** Where the build script lays out the reader for a platform, and where the app finds it when not packaged. */
export function vendorReaderFolder(projectRoot: string, platform: ReaderPlatformId): string {
  return join(projectRoot, 'vendor', 'handwriting-reader', platform)
}

/** Verified downloads are kept here under their upstream names, so a re-run needs no network. */
export function vendorDownloadsFolder(projectRoot: string): string {
  return join(projectRoot, 'vendor', 'handwriting-reader', 'downloads')
}
