import { useState } from 'react'
import type { SectionColor } from '../../recipes'
import type { StagedPicture } from '../../importing'

export interface NewSectionDraft {
  readonly name: string
  readonly color: SectionColor
  readonly picture: StagedPicture | null
  /** Set once saving was tried, so an empty name can be flagged. */
  readonly tried: boolean
}

export interface NewSectionDraftControls {
  readonly draft: NewSectionDraft
  readonly start: (color: SectionColor) => void
  readonly setName: (name: string) => void
  readonly setColor: (color: SectionColor) => void
  readonly setPicture: (picture: StagedPicture | null) => void
  readonly markTried: () => void
}

/** The new-section form's fields, kept above the pages so the left preview and the right form share them. */
export function useNewSectionDraft(): NewSectionDraftControls {
  const [draft, setDraft] = useState<NewSectionDraft>({ name: '', color: 'sage', picture: null, tried: false })
  return {
    draft,
    start: (color) => setDraft({ name: '', color, picture: null, tried: false }),
    setName: (name) => setDraft((current) => ({ ...current, name })),
    setColor: (color) => setDraft((current) => ({ ...current, color })),
    setPicture: (picture) => setDraft((current) => ({ ...current, picture })),
    markTried: () => setDraft((current) => ({ ...current, tried: true })),
  }
}
