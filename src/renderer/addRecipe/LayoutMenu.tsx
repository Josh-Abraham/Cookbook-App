import { useEffect, useRef, useState } from 'react'
import type { RecipeLayout } from '../../recipes'
import { LAYOUT_LIST } from '../recipePage/layouts'
import { LayoutSketch } from './LayoutSketch'
import './addRecipe.css'

interface LayoutMenuProps {
  readonly layout: RecipeLayout
  readonly onPick: (layout: RecipeLayout) => void
}

/** The header's Layout button and the popover of layout thumbnails it opens. */
export function LayoutMenu({ layout, onPick }: LayoutMenuProps) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const closeOutside = (event: MouseEvent): void => {
      if (event.target instanceof Node && root.current?.contains(event.target) !== true) setOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', closeOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('mousedown', closeOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [open])

  return (
    <div className="layout-menu" ref={root}>
      <button type="button" className="btn ghost" aria-haspopup="true" aria-expanded={open} onClick={() => setOpen(!open)}>
        Layout
      </button>
      {open ? (
        <div className="layout-popover" role="group" aria-label="Page layout">
          <div className="thumbs">
            {LAYOUT_LIST.map((option) => (
              <button
                key={option.id}
                type="button"
                className="thumb"
                aria-pressed={option.id === layout}
                onClick={() => {
                  onPick(option.id)
                  setOpen(false)
                }}
              >
                <LayoutSketch layout={option} />
                <span>{option.name}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  )
}
