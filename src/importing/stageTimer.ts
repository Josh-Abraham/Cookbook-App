export const IMPORT_STAGES = {
  fetchImage: 'fetch_image',
  stageImage: 'stage_image',
  parseClipboard: 'parse_clipboard',
  extract: 'extract',
  readFile: 'read_file',
  extractPdf: 'extract_pdf',
  decodeImage: 'decode_image',
  renderPdf: 'render_pdf',
  ocr: 'ocr',
  handwriting: 'handwriting',
  parseText: 'parse_text',
} as const

export type ImportStage = (typeof IMPORT_STAGES)[keyof typeof IMPORT_STAGES]

export type StageDurations = Readonly<Partial<Record<ImportStage, number>>>

/** Records how long each named stage of one import took, in milliseconds; a stage that runs more than once adds up. */
export interface StageTimer {
  /** Adds time that was measured elsewhere, such as inside the reader process. */
  add(stage: ImportStage, milliseconds: number): void
  time<Value>(stage: ImportStage, work: () => Value): Value
  timeAsync<Value>(stage: ImportStage, work: () => Promise<Value>): Promise<Value>
  durations(): StageDurations
}

export function createStageTimer(now: () => number): StageTimer {
  const recorded: Partial<Record<ImportStage, number>> = {}
  const add = (stage: ImportStage, milliseconds: number): void => {
    recorded[stage] = (recorded[stage] ?? 0) + milliseconds
  }
  const measure = (stage: ImportStage, startedAt: number): void => add(stage, now() - startedAt)
  return {
    add,
    time(stage, work) {
      const startedAt = now()
      try {
        return work()
      } finally {
        measure(stage, startedAt)
      }
    },
    async timeAsync(stage, work) {
      const startedAt = now()
      try {
        return await work()
      } finally {
        measure(stage, startedAt)
      }
    },
    durations: () => Object.fromEntries(Object.entries(recorded).map(([stage, milliseconds]) => [stage, Math.round(milliseconds)])),
  }
}
