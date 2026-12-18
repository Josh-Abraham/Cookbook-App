import type { ReactNode } from 'react'
import { PAGE_WIDTH, STAGE_HEIGHT, STAGE_WIDTH } from './fitScale'
import { useFitScale } from './useFitScale'
import './book.css'

interface DeskProps {
  readonly onOpenCover: () => void
  readonly errorText: string | null
  readonly actions?: ReactNode
  readonly children: ReactNode
}

/** Gives the stylesheet the page width from fitScale, so the book's widths live in one place. */
function setPageWidth(stage: HTMLDivElement | null): void {
  stage?.style.setProperty('--page-width', `${PAGE_WIDTH}px`)
}

/** The desk the book lies on, with its title and whatever buttons the current screen offers. */
export function Desk({ onOpenCover, errorText, actions, children }: DeskProps) {
  const scale = useFitScale()
  return (
    <div className="desk">
      <div className="stage-frame" style={{ width: STAGE_WIDTH * scale, height: STAGE_HEIGHT * scale }}>
      <div className="stage" ref={setPageWidth} style={{ width: STAGE_WIDTH, height: STAGE_HEIGHT, transform: `scale(${scale})` }}>
      <header className="desk-header">
        <button type="button" className="desk-name" onClick={onOpenCover}>
          Jessica's Cookbook
        </button>
        <div className="desk-actions">
          {errorText === null ? null : (
            <p role="alert" className="desk-alert">
              {errorText}
            </p>
          )}
          {actions}
        </div>
      </header>
      {children}
      </div>
      </div>
    </div>
  )
}
