import { useEffect, useState } from 'react'
import type { KeyboardEvent, MouseEvent } from 'react'

function ignoreActivation(event: MouseEvent | KeyboardEvent): void {
  if ('key' in event && event.key !== 'Enter') return
  event.preventDefault()
}

export function BookmarkletSetup() {
  const [code, setCode] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    void window.api.bookmarklet.code().then((result) => {
      if (result.ok) setCode(result.value)
      else setMessage(result.error.userMessage ?? result.error.message)
    })
  }, [])

  const copy = async (): Promise<void> => {
    const result = await window.api.bookmarklet.copy()
    setMessage(result.ok ? 'Bookmark code copied.' : (result.error.userMessage ?? result.error.message))
  }

  return (
    <details>
      <summary>Set up the Send to Cookbook bookmark</summary>
      <p>For sites that will not let Cookbook read the page.</p>
      <ol>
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
          <button type="button" disabled={code === null} onClick={() => void copy()}>Copy bookmark code</button> and paste it
          as the address of a new bookmark.
        </li>
        <li>On a recipe page, click the Send to Cookbook bookmark.</li>
        <li>Come back here and click Paste.</li>
      </ol>
      {message === null ? null : <p role="status">{message}</p>}
    </details>
  )
}
