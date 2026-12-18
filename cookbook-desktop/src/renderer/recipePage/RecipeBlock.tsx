import type { Block, NoteStyle } from './layouts'

export interface BlockContent {
  readonly title: string
  readonly categoryName: string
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
}

const DEFAULT_TITLE_SIZE = 38
const DEFAULT_TEXT_SIZE = 16

/** One block of a recipe page, absolutely placed at its layout position. */
export function RecipeBlock({ block, content, noteStyle }: RecipeBlockProps) {
  const body = renderBody(block, content, noteStyle)
  if (body === null) return null
  return (
    <div className="block" style={{ left: `${block.x}%`, top: `${block.y}%`, width: `${block.width}%`, height: `${block.height}%` }}>
      {body}
    </div>
  )
}

function renderBody(block: Block, content: BlockContent, noteStyle: NoteStyle) {
  const { options } = block
  switch (block.kind) {
    case 'title': {
      const align = options.align ?? 'left'
      return (
        <>
          <div className="cap" style={{ textAlign: align }}>
            {content.categoryName}
          </div>
          <h2 className="h block-title" style={{ fontSize: options.size ?? DEFAULT_TITLE_SIZE, textAlign: align }}>
            {content.title}
          </h2>
          <div className="block-meta" style={{ textAlign: align }}>
            {content.meta}
          </div>
        </>
      )
    }
    case 'picture':
      return (
        <div className="picture-block">
          {content.imageUrl === null ? 'Recipe picture' : <img src={content.imageUrl} alt={content.title} />}
          {options.overlay === true ? (
            <div className="picture-overlay">
              <div className="cap">{content.categoryName}</div>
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
      return content.notes === '' ? null : <Notes text={content.notes} style={noteStyle} />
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

function Notes({ text, style }: { readonly text: string; readonly style: NoteStyle }) {
  if (style === 'printed') {
    return (
      <div className="printed-notes">
        <div className="cap">Notes</div>
        <div className="printed-notes-text">{text}</div>
      </div>
    )
  }
  return (
    <div className={`note ${style}`}>
      {style === 'card' ? <span className="tape" aria-hidden="true" /> : null}
      <div className="cap">Notes</div>
      <div className="note-text">{text}</div>
    </div>
  )
}
