import type { CSSProperties, ReactNode } from 'react'
import { FittedTitle, fittedTitleSize } from './FittedTitle'
import type { Block, NoteStyle } from './layouts'

export interface BlockContent {
  readonly title: string
  readonly meta: string
  readonly ingredients: readonly string[]
  readonly steps: readonly string[]
  readonly notes: string
  readonly imageUrl: string | null
}

interface RecipeBlockProps {
  readonly block: Block
  readonly content: BlockContent
  readonly noteStyle: NoteStyle
  /** Opens the recipe for editing at its notes; offered where empty notes would be. */
  readonly onAddNote: () => void
}

const DEFAULT_TITLE_SIZE = 38
const DEFAULT_TEXT_SIZE = 16

/** Where a block sits on its page, shared by the viewing and editing renderers. */
export function blockPlacement(block: Block): CSSProperties {
  return { left: `${block.x}%`, top: `${block.y}%`, width: `${block.width}%`, height: `${block.height}%` }
}

/** One block of a recipe page, absolutely placed at its layout position. */
export function RecipeBlock({ block, content, noteStyle, onAddNote }: RecipeBlockProps) {
  const body = renderBody(block, content, noteStyle, onAddNote)
  if (body === null) return null
  return (
    <div className="block" style={blockPlacement(block)}>
      {body}
    </div>
  )
}

function renderBody(block: Block, content: BlockContent, noteStyle: NoteStyle, onAddNote: () => void) {
  const { options } = block
  switch (block.kind) {
    case 'title': {
      const align = options.align ?? 'left'
      const size = options.size ?? DEFAULT_TITLE_SIZE
      return (
        <FittedTitle size={size} title={content.title}>
          <h2 className="h block-title" style={{ fontSize: fittedTitleSize(size), textAlign: align }}>
            {content.title}
          </h2>
          <div className="block-meta" style={{ textAlign: align }}>
            {content.meta}
          </div>
        </FittedTitle>
      )
    }
    case 'picture':
      return (
        <div className="picture-block">
          {content.imageUrl === null ? 'Recipe picture' : <img src={content.imageUrl} alt={content.title} />}
          {options.overlay === true ? (
            <div className="picture-overlay">
              <div className="picture-overlay-title">{content.title}</div>
              <div className="picture-overlay-meta">{content.meta}</div>
            </div>
          ) : null}
        </div>
      )
    case 'ingredients':
      return (
        <>
          <h3 className="cap block-heading">Ingredients</h3>
          <div style={{ columnCount: options.cols ?? 1, columnGap: 20 }}>
            {content.ingredients.map((text, index) => (
              <div key={index} className="ingredient-row" style={{ fontSize: options.size ?? DEFAULT_TEXT_SIZE }}>
                {text}
              </div>
            ))}
          </div>
        </>
      )
    case 'method':
      return (
        <>
          <h3 className="cap block-heading">Method</h3>
          {content.steps.map((text, index) => (
            <div key={index} className="step-row" style={{ fontSize: options.size ?? DEFAULT_TEXT_SIZE }}>
              <span className="step-number">{index + 1}</span>
              <span>{text}</span>
            </div>
          ))}
        </>
      )
    case 'notes':
      return (
        <NoteFrame style={noteStyle}>
          {content.notes === '' ? (
            <button type="button" className="add" onClick={onAddNote}>
              + Add a note
            </button>
          ) : (
            <div className={noteTextClass(noteStyle)}>{content.notes}</div>
          )}
        </NoteFrame>
      )
    case 'flow':
      return (
        <div className="flow">
          <h3 className="cap flow-heading">Ingredients</h3>
          {content.ingredients.map((text, index) => (
            <div key={index} className="flow-row">
              {text}
            </div>
          ))}
          <h3 className="cap flow-heading later">Method</h3>
          {content.steps.map((text, index) => (
            <p key={index}>
              <b>{index + 1}.</b> {text}
            </p>
          ))}
        </div>
      )
  }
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
