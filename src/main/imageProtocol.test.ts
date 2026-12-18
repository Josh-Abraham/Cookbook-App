import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { imageFileName } from '../images/imageFiles'
import { imageIdNumbered, imageSandbox } from '../testSupport/imageFolderSupport'
import type { ImageSandbox } from '../testSupport/imageFolderSupport'
import { createImageProtocolHandler } from './imageProtocol'

const ID = imageIdNumbered(0xabc)
const BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xd9])

let sandbox: ImageSandbox
let handle: (request: Request) => Promise<Response>

beforeEach(() => {
  sandbox = imageSandbox()
  sandbox.put('stored', ID, BYTES)
  sandbox.put('staged', imageIdNumbered(0xdef), BYTES)
  writeFileSync(join(sandbox.directory.path, 'secret.jpg'), 'secret')
  handle = createImageProtocolHandler(sandbox.folders)
})
afterEach(() => {
  sandbox.directory.remove()
})

const ask = (url: string): Promise<Response> => handle(new Request(url))

describe('image protocol handler', () => {
  it('serves a stored picture as no-store image/jpeg', async () => {
    const response = await ask(`cookbook-image://recipe/${ID}`)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('image/jpeg')
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect([...new Uint8Array(await response.arrayBuffer())]).toEqual([...BYTES])
  })

  it('serves a staged picture from the staged host', async () => {
    const response = await ask(`cookbook-image://staged/${imageIdNumbered(0xdef)}`)
    expect(response.status).toBe(200)
  })

  it('does not serve a staged picture under the recipe host or the reverse', async () => {
    expect((await ask(`cookbook-image://recipe/${imageIdNumbered(0xdef)}`)).status).toBe(404)
    expect((await ask(`cookbook-image://staged/${ID}`)).status).toBe(404)
  })

  it.each([
    ['unknown id', `cookbook-image://recipe/${imageIdNumbered(0x999)}`],
    ['unknown host', `cookbook-image://other/${ID}`],
    ['no id', 'cookbook-image://recipe/'],
    ['no path', 'cookbook-image://recipe'],
    ['uppercase uuid', `cookbook-image://recipe/${ID.toUpperCase()}`],
    ['non-v4 uuid', 'cookbook-image://recipe/00000abc-0000-1000-8000-000000000000'],
    ['file name with extension', `cookbook-image://recipe/${imageFileName(ID)}`],
    ['dot dot', 'cookbook-image://recipe/..'],
    ['dot dot to secret', 'cookbook-image://recipe/../secret.jpg'],
    ['encoded dot dot', 'cookbook-image://recipe/%2e%2e'],
    ['encoded dot dot to secret', 'cookbook-image://recipe/%2e%2e/secret.jpg'],
    ['encoded slash', `cookbook-image://recipe/staged%2f${ID}`],
    ['encoded backslash', `cookbook-image://recipe/..%5csecret.jpg`],
    ['two segments', `cookbook-image://recipe/a/${ID}`],
    ['trailing slash', `cookbook-image://recipe/${ID}/`],
    ['query', `cookbook-image://recipe/${ID}?x=1`],
    ['empty query', `cookbook-image://recipe/${ID}?`],
    ['hash', `cookbook-image://recipe/${ID}#frag`],
    ['empty hash', `cookbook-image://recipe/${ID}#`],
    ['encoded id character', `cookbook-image://recipe/${ID.replace('a', '%61')}`],
  ])('answers 404 for %s', async (_name, url) => {
    expect((await ask(url)).status).toBe(404)
  })

  it('answers 404 when the id names a folder rather than a file', async () => {
    mkdirSync(join(sandbox.folders.stored, imageFileName(imageIdNumbered(7))), { recursive: true })
    expect((await ask(`cookbook-image://recipe/${imageIdNumbered(7)}`)).status).toBe(404)
  })
})
