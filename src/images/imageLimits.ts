import { OCR_LIMITS } from '../import/ocr/ocrLimits'

export const IMAGE_LIMITS = {
  maxBytes: OCR_LIMITS.maxImageBytes,
  maxLongEdgePixels: 2000,
  jpegQuality: 85,
  downloadDeadlineMs: 15_000,
  reencodeDeadlineMs: 15_000,
  maxRedirects: 5,
} as const
