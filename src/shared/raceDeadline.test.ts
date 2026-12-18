import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { raceDeadline } from './raceDeadline'

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('raceDeadline', () => {
  it('returns the value when the work finishes first and leaves no timer behind', async () => {
    const result = await raceDeadline(Promise.resolve(7), 1000)
    expect(result).toEqual({ timedOut: false, value: 7 })
    expect(vi.getTimerCount()).toBe(0)
  })

  it('reports a timeout when the deadline passes first', async () => {
    const pending = raceDeadline(new Promise<number>(() => undefined), 1000)
    await vi.advanceTimersByTimeAsync(999)
    let settled = false
    void pending.then(() => (settled = true))
    await vi.advanceTimersByTimeAsync(0)
    expect(settled).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(await pending).toEqual({ timedOut: true })
  })

  it('rejects when the work rejects first and clears its timer', async () => {
    await expect(raceDeadline(Promise.reject(new Error('boom')), 1000)).rejects.toThrow('boom')
    expect(vi.getTimerCount()).toBe(0)
  })
})
