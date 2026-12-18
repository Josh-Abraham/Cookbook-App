/** What an export wrote; missingPictures counts recipes exported without a picture because its file was unusable. */
export interface CookbookExportSummary {
  readonly recipes: number
  readonly pictures: number
  readonly missingPictures: number
}

/** What an import prepared; droppedPictures counts recipes imported without a picture that the file did not supply validly. */
export interface CookbookImportSummary {
  readonly recipes: number
  readonly pictures: number
  readonly droppedPictures: number
}

/** Writes the whole live cookbook as a fresh export file at targetPath. */
export type CookbookFileWriter = (targetPath: string) => CookbookExportSummary

export interface RestoreRequest {
  readonly sourcePath: string
  readonly databasePath: string
  readonly imagesFolder: string
}

/** Validates an export file and builds a brand-new database and picture folder from it; never writes the source. */
export type CookbookFileRestorer = (request: RestoreRequest) => CookbookImportSummary

export interface CookbookDialogs {
  chooseExportTarget(): Promise<string | null>
  chooseImportSource(): Promise<string | null>
}

export interface CookbookMessages {
  showInfo(text: string): Promise<void>
  showError(text: string): Promise<void>
}
