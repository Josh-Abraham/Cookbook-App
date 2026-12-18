import type { CategoryId } from '../../recipes'
import { choosePicture } from '../shared/choosePicture'
import { describeError } from '../shared/describeError'
import type { NewSectionDraft } from './useNewSectionDraft'

type Report = (text: string | null) => void

/** Lets the person pick a picture for an existing section; true when the section now has the new picture. */
export async function changeSectionPicture(id: CategoryId, report: Report): Promise<boolean> {
  const picture = await choosePicture(report)
  if (picture === null) return false
  const result = await window.api.categories.setPicture(id, { kind: 'staged', token: picture.token })
  if (!result.ok) {
    report(describeError(result.error))
    return false
  }
  return true
}

/** Removes an empty section; true when it is gone. The main process refuses a section with recipes or the last one, which is reported. */
export async function removeSection(id: CategoryId, report: Report): Promise<boolean> {
  const result = await window.api.categories.delete(id)
  if (!result.ok) {
    report(describeError(result.error))
    return false
  }
  return true
}

/** Saves the draft as a new section and returns its id; null when the save failed, which is reported. */
export async function createSection(draft: NewSectionDraft, report: Report): Promise<CategoryId | null> {
  const result = await window.api.categories.create({
    name: draft.name.trim(),
    color: draft.color,
    image: draft.picture === null ? { kind: 'none' } : { kind: 'staged', token: draft.picture.token },
  })
  if (!result.ok) {
    report(describeError(result.error))
    return null
  }
  return result.value.id
}
