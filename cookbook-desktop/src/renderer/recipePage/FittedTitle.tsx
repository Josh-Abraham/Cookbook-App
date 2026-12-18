import { useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'

const SMALLEST_TITLE_SIZE = 22
const SIZE_STEP = 2

interface FittedTitleProps {
  /** The title's size when it fits as is. */
  readonly size: number
  /** The title text; the fit is measured again whenever it changes. */
  readonly title: string
  readonly children: ReactNode
}

/** The size a title inside FittedTitle is drawn at: its own size until FittedTitle has measured. */
export function fittedTitleSize(size: number): string {
  return `var(--title-size, ${size}px)`
}

/**
 * Fills its block and shrinks the title inside it (drawn at `fittedTitleSize`) in small steps, down to a floor,
 * until the title and what sits under it (time, servings) fit the block's height. Measured again on resize.
 */
export function FittedTitle({ size, title, children }: FittedTitleProps) {
  const box = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const element = box.current
    if (element === null) return
    // Set directly rather than through React's style prop, so a re-render never undoes the measured size.
    const fit = (): void => {
      let next = size
      element.style.setProperty('--title-size', `${next}px`)
      while (next > SMALLEST_TITLE_SIZE && element.scrollHeight > element.clientHeight) {
        next -= SIZE_STEP
        element.style.setProperty('--title-size', `${next}px`)
      }
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(element)
    return () => observer.disconnect()
  }, [size, title])

  return (
    <div ref={box} className="fitted-title">
      {children}
    </div>
  )
}
