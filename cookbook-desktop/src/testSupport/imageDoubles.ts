import { parseImageId } from '../images/imageId'
import type { ImageFetcher } from '../importing/pictures/imageFetcher'
import type { ImageStager } from '../importing/pictures/imageStager'
import type { ImageStore } from '../images/imageStore'
import type { PictureStep } from '../importing/pictures/importPicture'
import type { ImageDependencies } from '../ipc/handlers'

export const noPicture: PictureStep = () => Promise.resolve({ image: null })

const unused = (name: string) => (): Promise<never> => Promise.reject(new Error(`${name} not used in these tests`))

const UNUSED_STORE: ImageStore = { stage: unused('image store'), promote: unused('image store'), remove: unused('image store'), cleanup: unused('image store') }
const UNUSED_STAGER: ImageStager = { stage: unused('image stager') }
const UNUSED_FETCHER: ImageFetcher = { fetch: unused('image fetcher') }

/** Image dependencies for tests that never touch pictures: any call fails the test. */
export const UNUSED_IMAGES: ImageDependencies = { store: UNUSED_STORE, stager: UNUSED_STAGER, fetcher: UNUSED_FETCHER }

export const STUB_IMAGE_ID = parseImageId('11111111-1111-4111-8111-111111111111')

/** Image dependencies where every download and staging succeeds without touching disk or network. */
export const STUB_IMAGES: ImageDependencies = {
  store: UNUSED_STORE,
  stager: { stage: () => Promise.resolve(STUB_IMAGE_ID) },
  fetcher: { fetch: () => Promise.resolve({ ok: true, bytes: new Uint8Array([1]) }) },
}
