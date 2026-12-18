export interface PickedFile {
  readonly path: string
}

/** Asks the user for files; null when they cancel. Paths stay in the main process. */
export interface FilePicker {
  pickPdf(): Promise<PickedFile | null>
  pickPhotos(): Promise<ReadonlyArray<PickedFile> | null>
  pickPicture(): Promise<PickedFile | null>
}
