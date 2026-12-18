/** The system clipboard, read and written from the main process. */
export interface Clipboard {
  readText(): Promise<string>
  writeText(text: string): Promise<void>
}
