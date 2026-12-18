import type { ReactNode } from 'react'
import { STAGE_HEIGHT, STAGE_WIDTH } from './fitScale'
import { useFitScale } from './useFitScale'
import './book.css'

interface DeskProps {
  readonly countText: string
  readonly errorText: string | null
  readonly actions?: ReactNode
  readonly children: ReactNode
}

/** The desk the book lies on, with its title, the recipe count and whatever buttons the current screen offers. */
export function Desk({ countText, errorText, actions, children }: DeskProps) {
  const scale = useFitScale()
  return (
    <div className="desk">
      <div className="stage-frame" style={{ width: STAGE_WIDTH * scale, height: STAGE_HEIGHT * scale }}>
      <div className="stage" style={{ width: STAGE_WIDTH, height: STAGE_HEIGHT, transform: `scale(${scale})` }}>
      <header className="desk-header">
        <div className="desk-title">
          <span className="desk-name">Jessica's Cookbook</span>
          <span className="desk-count">{countText}</span>
        </div>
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
