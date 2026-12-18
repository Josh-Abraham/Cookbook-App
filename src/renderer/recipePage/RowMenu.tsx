import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'

export interface RowMenuItem {
  readonly label: string
  readonly disabled?: boolean
  readonly onChoose: () => void
}

interface RowMenuProps {
  /** Names the row for assistive tech, as in "Ingredient 2". */
  readonly rowName: string
  readonly items: readonly RowMenuItem[]
}

const ARROW_STEP: Readonly<Record<string, number>> = { ArrowDown: 1, ArrowUp: -1 }

/** A small "⋯" button that opens a menu of what can be done to one row; it closes on a choice, Escape or a click elsewhere. */
export function RowMenu({ rowName, items }: RowMenuProps) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLSpanElement>(null)
  const button = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const closeOutside = (event: PointerEvent): void => {
      if (event.target instanceof Node && root.current?.contains(event.target) !== true) setOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    root.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')?.focus()
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [open])

  const onMenuKey = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Escape') {
      event.stopPropagation()
      setOpen(false)
      button.current?.focus()
      return
    }
    const step = ARROW_STEP[event.key]
    if (step === undefined) return
    event.preventDefault()
    const enabled = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)'))
    const at = enabled.findIndex((item) => item === document.activeElement)
    enabled[(at + step + enabled.length) % enabled.length]?.focus()
  }

  return (
    <span className={open ? 'row-controls open' : 'row-controls'} ref={root}>
      <button
        type="button"
        ref={button}
        className="row-menu-button"
        aria-label={`${rowName} options`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        <span aria-hidden="true">⋯</span>
      </button>
      {open ? (
        <div className="row-menu" role="menu" aria-label={`${rowName} options`} onKeyDown={onMenuKey}>
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              disabled={item.disabled === true}
              onClick={() => {
                setOpen(false)
                item.onChoose()
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </span>
  )
}
