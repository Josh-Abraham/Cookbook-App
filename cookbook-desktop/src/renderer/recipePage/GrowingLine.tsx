import type { CSSProperties } from 'react'

interface GrowingLineProps {
  readonly value: string
  readonly onChange: (text: string) => void
  readonly ariaLabel: string
  readonly placeholder?: string
  readonly className?: string
  readonly style?: CSSProperties
  readonly invalid?: boolean
  readonly describedBy?: string | undefined
}

/** A text field that wraps onto more lines as the text needs, but holds one line of text: Enter and pasted line breaks are dropped. */
export function GrowingLine({ value, onChange, ariaLabel, placeholder, className, style, invalid, describedBy }: GrowingLineProps) {
  return (
    <textarea
      className={`edit-field grow ${className ?? ''}`}
      style={style}
      rows={1}
      aria-label={ariaLabel}
      aria-invalid={invalid}
      aria-describedby={describedBy}
      placeholder={placeholder}
      value={value}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.preventDefault()
      }}
      onChange={(event) => onChange(event.target.value.replace(/\s*\n\s*/g, ' '))}
    />
  )
}
