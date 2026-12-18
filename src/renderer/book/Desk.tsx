import type { ReactNode } from 'react'
import { STAGE_HEIGHT } from './fitScale'
import { useFitScale } from './useFitScale'
import './book.css'

interface DeskProps {
  readonly onOpenCover: () => void
  readonly errorText: string | null
  readonly actions?: ReactNode
  readonly children: ReactNode
}

/** The desk the book lies on, with its title and whatever buttons the current screen offers. */
export function Desk({ onOpenCover, errorText, actions, children }: DeskProps) {
  const { pageWidth, stageWidth, scale } = useFitScale()
  // Gives the stylesheet the page width from fitStage, so the book's widths live in one place.
  const setPageWidth = (stage: HTMLDivElement | null): void => stage?.style.setProperty('--page-width', `${pageWidth}px`)
  return (
    <div className="desk">
      <div className="stage-frame" style={{ width: stageWidth * scale, height: STAGE_HEIGHT * scale }}>
      <div className="stage" ref={setPageWidth} style={{ width: stageWidth, height: STAGE_HEIGHT, transform: `scale(${scale})` }}>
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
