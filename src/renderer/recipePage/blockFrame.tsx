import type { CSSProperties, ReactNode } from 'react'
import type { Block, NoteStyle } from './layouts'

/** Where a block sits on its page. */
export function blockPlacement(block: Block): CSSProperties {
  return { left: `${block.x}%`, top: `${block.y}%`, width: `${block.width}%`, height: `${block.height}%` }
}

export function noteTextClass(style: NoteStyle): string {
  return style === 'printed' ? 'printed-notes-text' : 'note-text'
}

/** The notes block's paper (printed rule, card or sticky note); the text, or its editor, goes inside. */
export function NoteFrame({ style, children }: { readonly style: NoteStyle; readonly children: ReactNode }) {
  if (style === 'printed') {
    return (
      <div className="printed-notes">
        <div className="cap">Notes</div>
        {children}
      </div>
    )
  }
  return (
    <div className={`note ${style}`}>
      {style === 'card' ? <span className="tape" aria-hidden="true" /> : null}
      <div className="cap">Notes</div>
      {children}
    </div>
  )
}
