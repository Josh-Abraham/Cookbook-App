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
    // Measured again when the block resizes, when its contents change size (a field growing to wrap) and once the fonts load,
    // since each can make the title taller than when it was first fitted. Settles because the same text fits at the same size.
    // Refitting inside the observer's callback would resize what it watches mid-delivery, so it waits for the next frame.
    let frame = 0
    const fitNextFrame = (): void => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(fit)
    }
    const observer = new ResizeObserver(fitNextFrame)
    observer.observe(element)
    for (const child of Array.from(element.children)) observer.observe(child)
    let mounted = true
    void document.fonts.ready.then(() => {
      if (mounted) fit()
    })
    return () => {
      mounted = false
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [size, title])

  return (
    <div ref={box} className="fitted-title">
      {children}
    </div>
  )
}
