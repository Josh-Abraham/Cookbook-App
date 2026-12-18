export type DeadlineResult<Value> = { readonly timedOut: false; readonly value: Value } | { readonly timedOut: true }

/** Waits for the work or for the deadline, whichever comes first; the caller kills whatever the work runs in when it timed out. */
export async function raceDeadline<Value>(work: Promise<Value>, deadlineMs: number): Promise<DeadlineResult<Value>> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const elapsed = new Promise<DeadlineResult<Value>>((resolve) => {
    timer = setTimeout(() => resolve({ timedOut: true }), deadlineMs)
  })
  try {
    return await Promise.race([work.then((value): DeadlineResult<Value> => ({ timedOut: false, value })), elapsed])
  } finally {
    clearTimeout(timer)
  }
}
