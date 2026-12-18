/** Decodes untrusted image bytes in the reader process and returns clean JPEG bytes; fails with a catalogue error. */
export interface ImageReencoder {
  reencode(bytes: Uint8Array): Promise<Uint8Array>
}
