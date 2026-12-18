import type { PickedFile } from './filePicker'

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })

function fileNameOf(file: PickedFile): string {
  return file.path.split(/[\\/]/).at(-1) ?? file.path
}

/** Files sorted by name with numbers compared as numbers (IMG_2 before IMG_10), so shots of consecutive pages stay in page order. */
export function sortByNaturalName(files: ReadonlyArray<PickedFile>): ReadonlyArray<PickedFile> {
  return [...files].sort((first, second) => collator.compare(fileNameOf(first), fileNameOf(second)))
}
