export const PDF_LIMITS = {
  maxBytes: 20 * 1024 * 1024,
  maxPages: 30,
  maxChars: 2_000_000,
  maxItemsPerPage: 20_000,
  deadlineMs: 20_000,
} as const
