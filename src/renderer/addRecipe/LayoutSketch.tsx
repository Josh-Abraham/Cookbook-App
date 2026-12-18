import type { CSSProperties } from 'react'
import type { Block, BlockKind, PageLayout } from '../recipePage/layouts'

interface LayoutSketchProps {
  readonly layout: PageLayout
  /** A small sketch is plain; the large preview also names each block. */
  readonly size: 'small' | 'large'
}

const LINES = (color: string, gap: number): string => `repeating-linear-gradient(to bottom, ${color} 0 2px, transparent 2px ${gap}px)`

const WIRE_BACKGROUND: Readonly<Record<BlockKind, string>> = {
  title: 'transparent',
  picture: 'transparent',
  notes: 'transparent',
  ingredients: `${LINES('#CDBDA2', 7)} left top / 72% 100% no-repeat`,
  method: LINES('#DDD1BC', 6),
  flow: `${LINES('#DDD1BC', 6)} left top / 46% 100% no-repeat, ${LINES('#DDD1BC', 6)} right top / 46% 100% no-repeat`,
}

const BLOCK_LABEL: Readonly<Record<BlockKind, string>> = {
  title: 'Title',
  picture: 'Picture',
  ingredients: 'Ingredients',
  method: 'Method',
  notes: 'Notes',
  flow: 'Ingredients + method',
}

function PictureGlyph() {
  return (
    <span className="sketch-picture">
      <svg viewBox="0 0 24 24" fill="none" stroke="#A8957A" strokeWidth="1.5" aria-hidden="true">
        <rect x="3" y="5" width="18" height="14" rx="1.5" />
        <circle cx="9" cy="10" r="1.6" />
        <path d="M4 18l5-5 3 3 3-4 5 6" />
      </svg>
    </span>
  )
}

function SketchBlock({ block, labelled }: { readonly block: Block; readonly labelled: boolean }) {
  const style: CSSProperties = { left: `${block.x}%`, top: `${block.y}%`, width: `${block.width}%`, height: `${block.height}%`, background: WIRE_BACKGROUND[block.kind] }
  return (
    <span className="sketch-block" style={style}>
      {block.kind === 'title' ? (
        <span className="sketch-title" style={{ alignItems: block.options.align === 'center' ? 'center' : 'flex-start' }}>
          <span className="sketch-title-main" />
          <span className="sketch-title-sub" />
        </span>
      ) : null}
      {block.kind === 'picture' ? <PictureGlyph /> : null}
      {block.kind === 'notes' ? <span className="sketch-note" /> : null}
      {labelled ? <span className="sketch-label">{BLOCK_LABEL[block.kind]}</span> : null}
    </span>
  )
}

/** A two-page sketch of where a layout puts its blocks. */
export function LayoutSketch({ layout, size }: LayoutSketchProps) {
  const labelled = size === 'large'
  return (
    <span className={`sketch ${size}`} aria-hidden="true">
      <span className="sketch-page left">
        <span className="sketch-text">
          {layout.left.map((block, index) => (
            <SketchBlock key={index} block={block} labelled={labelled} />
          ))}
        </span>
      </span>
      <span className="sketch-page right">
        <span className="sketch-text">
          {layout.right.map((block, index) => (
            <SketchBlock key={index} block={block} labelled={labelled} />
          ))}
        </span>
      </span>
    </span>
  )
}
