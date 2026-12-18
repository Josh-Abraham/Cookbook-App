import { utilityProcess } from 'electron'
import { replyEnvelopeSchema } from '../reader/readerProtocol'
import type { ReaderWorker } from '../reader/utilityReader'

interface PendingRequest {
  readonly resolve: (reply: unknown) => void
  readonly reject: (reason: Error) => void
}

/** Starts the reader utility process (its own bundle, see electron.vite.config.ts). Each request carries an id; only the reply with that id answers it. */
export function startReaderUtilityWorker(modulePath: string, onExit: () => void): ReaderWorker {
  const child = utilityProcess.fork(modulePath, [], { serviceName: 'cookbook-reader' })
  const pending = new Map<number, PendingRequest>()
  let nextId = 0
  child.on('message', (message: unknown) => {
    const envelope = replyEnvelopeSchema.safeParse(message)
    if (!envelope.success) return
    const request = pending.get(envelope.data.id)
    if (request === undefined) return
    pending.delete(envelope.data.id)
    request.resolve(envelope.data.reply)
  })
  child.on('exit', (code) => {
    for (const request of pending.values()) request.reject(new Error(`Reader exited with code ${code}`))
    pending.clear()
    onExit()
  })
  return {
    request: (request) =>
      new Promise((resolve, reject) => {
        nextId += 1
        pending.set(nextId, { resolve, reject })
        child.postMessage({ id: nextId, request })
      }),
    kill: () => void child.kill(),
  }
}
