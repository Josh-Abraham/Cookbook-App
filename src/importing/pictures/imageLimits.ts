import { STORED_IMAGE_LIMITS } from '../../images'

export const IMAGE_LIMITS = {
  maxBytes: STORED_IMAGE_LIMITS.maxBytes,
  maxLongEdgePixels: 2000,
  jpegQuality: 85,
  downloadDeadlineMs: 15_000,
  reencodeDeadlineMs: 15_000,
  maxRedirects: 5,
} as const
