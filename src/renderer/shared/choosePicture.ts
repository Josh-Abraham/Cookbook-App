import type { StagedPicture } from '../../importing'
import { describeError } from './describeError'

/** Asks the person to pick a picture file; null when they cancel or the call fails, in which case the failure is reported. */
export async function choosePicture(report: (text: string | null) => void): Promise<StagedPicture | null> {
  const result = await window.api.images.stageFromFile()
  if (!result.ok) {
    report(describeError(result.error))
    return null
  }
  report(null)
  return result.value.kind === 'staged' ? { token: result.value.token, imageUrl: result.value.imageUrl } : null
}
