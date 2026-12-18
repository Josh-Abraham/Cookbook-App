import { useEffect, useState } from 'react'
import type { KeyboardEvent, MouseEvent } from 'react'
import { describeError } from '../shared/describeError'

function ignoreActivation(event: MouseEvent | KeyboardEvent): void {
  if ('key' in event && event.key !== 'Enter') return
  event.preventDefault()
}

interface BookmarkStepsProps {
  readonly onBack: () => void
}

/** How to put the Send to Cookbook bookmark in a browser: drag it, or copy its code. */
export function BookmarkSteps({ onBack }: BookmarkStepsProps) {
  const [code, setCode] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    void window.api.bookmarklet.code().then((result) => {
      if (result.ok) setCode(result.value)
      else setMessage(describeError(result.error))
    })
  }, [])

  const copy = async (): Promise<void> => {
    const result = await window.api.bookmarklet.copy()
    setMessage(result.ok ? 'Bookmark code copied.' : describeError(result.error))
  }

  return (
    <div className="add-page">
      <h2 className="h add-title">The Cookbook bookmark</h2>
      <p className="add-lead">For sites that will not let Cookbook read the page.</p>
      <ol className="bookmark-steps">
        <li>
          Drag{' '}
          {code === null ? null : (
            <a
              ref={(node) => {
                // React 19 blocks javascript: URLs in the href prop, so the bookmarklet is set on the element directly.
                if (node !== null) node.href = code
              }}
              onClick={ignoreActivation}
              onAuxClick={ignoreActivation}
              onKeyDown={ignoreActivation}
            >
              Send to Cookbook
            </a>
          )}{' '}
          to your browser's bookmarks bar, or{' '}
          <button type="button" className="inline-link" disabled={code === null} onClick={() => void copy()}>
            copy the bookmark code
          </button>{' '}
          and paste it as the address of a new bookmark.
        </li>
        <li>On a recipe page, click the Send to Cookbook bookmark.</li>
        <li>Come back here, choose Add a recipe, then Paste.</li>
      </ol>
      {message === null ? null : <p role="status">{message}</p>}
      <div>
        <button type="button" className="add" onClick={onBack}>
          Back to the choices
        </button>
      </div>
    </div>
  )
}
