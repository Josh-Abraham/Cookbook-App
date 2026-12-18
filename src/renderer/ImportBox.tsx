interface ImportBoxProps {
  readonly busy: boolean
  readonly onPaste: () => void
  readonly onImportPdf: () => void
  readonly onImportPhotos: () => void
}

export function ImportBox({ busy, onPaste, onImportPdf, onImportPhotos }: ImportBoxProps) {
  return (
    <form aria-label="Import a recipe">
      <p>
        <button type="button" disabled={busy} onClick={onImportPdf}>Import PDF</button>{' '}
        <button type="button" disabled={busy} onClick={onImportPhotos}>Import photo</button>{' '}
        <button type="button" disabled={busy} onClick={onPaste}>Paste</button>
      </p>
      {busy ? <p role="status">Importing the recipe...</p> : null}
    </form>
  )
}
