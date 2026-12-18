import { beforeEach, describe, expect, it, vi } from 'vitest'
import { track } from '../testSupport/importSupport'
import type { ReaderRequest } from '../reader/readerProtocol'

interface ForkedChild {
  readonly posted: unknown[]
  killed: number
  emit(event: string, ...args: unknown[]): boolean
}

const forked: { children: ForkedChild[] } = vi.hoisted(() => ({ children: [] }))

vi.mock('electron', async () => {
  const { EventEmitter } = await import('node:events')
  class FakeChild extends EventEmitter {
    readonly posted: unknown[] = []
    killed = 0

    postMessage(message: unknown): void {
      this.posted.push(message)
    }

    kill(): boolean {
      this.killed += 1
      return true
    }
  }
  return {
    utilityProcess: {
      fork: () => {
        const child = new FakeChild()
        forked.children.push(child)
        return child
      },
    },
  }
})

import { startReaderUtilityWorker } from './readerUtilityWorker'

const EXTRACT: ReaderRequest = { kind: 'extractPdfText', bytes: new Uint8Array([1]) }
const RECOGNIZE: ReaderRequest = { kind: 'recognizeImage', bytes: new Uint8Array([2]) }

function child(): ForkedChild {
  const found = forked.children[0]
  if (found === undefined) throw new Error('no child was forked')
  return found
}

function idOfPost(index: number): unknown {
  const posted = child().posted[index]
  return typeof posted === 'object' && posted !== null && 'id' in posted ? posted.id : undefined
}

beforeEach(() => {
  forked.children.length = 0
})

describe('startReaderUtilityWorker request ids', () => {
  it('sends each request with its own id and resolves it with the reply carrying that id', async () => {
    const worker = startReaderUtilityWorker('/reader.js', () => undefined)
    const first = worker.request(EXTRACT)
    const second = worker.request(RECOGNIZE)
    expect(idOfPost(0)).not.toBe(idOfPost(1))
    child().emit('message', { id: idOfPost(1), reply: 'second answer' })
    child().emit('message', { id: idOfPost(0), reply: 'first answer' })
    expect(await first).toBe('first answer')
    expect(await second).toBe('second answer')
  })

  it('ignores a stray reply with an id nothing is waiting for, and still answers the real request', async () => {
    const worker = startReaderUtilityWorker('/reader.js', () => undefined)
    const request = worker.request(RECOGNIZE)
    const pending = track(request)
    child().emit('message', { id: 9999, reply: 'stray' })
    await Promise.resolve()
    expect(pending.settled()).toBeUndefined()
    child().emit('message', { id: idOfPost(0), reply: 'real' })
    expect(await request).toBe('real')
  })

  it('does not let a late duplicate of an answered request answer the next one', async () => {
    const worker = startReaderUtilityWorker('/reader.js', () => undefined)
    const first = worker.request(EXTRACT)
    const firstId = idOfPost(0)
    child().emit('message', { id: firstId, reply: 'first' })
    expect(await first).toBe('first')
    const second = track(worker.request(RECOGNIZE))
    child().emit('message', { id: firstId, reply: 'late duplicate of the first reply' })
    await Promise.resolve()
    expect(second.settled()).toBeUndefined()
    child().emit('message', { id: idOfPost(1), reply: 'second' })
    await Promise.resolve()
    expect(second.settled()).toEqual({ ok: true, value: 'second' })
  })

  it.each([['a bare string', 'hello'], ['null', null], ['no id', { reply: 'x' }], ['a string id', { id: '1', reply: 'x' }]])(
    'ignores a message that is %s',
    async (_name, message) => {
      const worker = startReaderUtilityWorker('/reader.js', () => undefined)
      const pending = track(worker.request(EXTRACT))
      child().emit('message', message)
      await Promise.resolve()
      expect(pending.settled()).toBeUndefined()
    },
  )
})

describe('startReaderUtilityWorker exit and kill', () => {
  it('rejects every pending request when the process exits and tells the lifecycle once', async () => {
    const onExit = vi.fn()
    const worker = startReaderUtilityWorker('/reader.js', onExit)
    const first = track(worker.request(EXTRACT))
    const second = track(worker.request(RECOGNIZE))
    child().emit('exit', 1)
    await Promise.resolve()
    expect(first.settled()).toMatchObject({ ok: false })
    expect(second.settled()).toMatchObject({ ok: false })
    expect(onExit).toHaveBeenCalledTimes(1)
  })

  it('ignores a reply that arrives after the process exited', async () => {
    const worker = startReaderUtilityWorker('/reader.js', () => undefined)
    const pending = track(worker.request(EXTRACT))
    child().emit('exit', 1)
    child().emit('message', { id: idOfPost(0), reply: 'ghost' })
    await Promise.resolve()
    expect(pending.settled()).toMatchObject({ ok: false })
  })

  it('kills the child process', () => {
    startReaderUtilityWorker('/reader.js', () => undefined).kill()
    expect(child().killed).toBe(1)
  })
})
