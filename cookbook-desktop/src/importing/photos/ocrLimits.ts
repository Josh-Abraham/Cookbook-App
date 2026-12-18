import { STORED_IMAGE_LIMITS } from '../../images'

export const OCR_LIMITS = {
  maxImages: 10,
  maxScanPages: 10,
  maxImageBytes: STORED_IMAGE_LIMITS.maxBytes,
  maxMegapixels: 50,
  maxLongEdgePixels: 4000,
  upscaleBelowPixels: 1500,
  probeLongEdgePixels: 1000,
  scanPageMaxReadableChars: 20,
  lowConfidenceBelow: 60,
  rotationConfidenceGain: 15,
  itemDeadlineMs: 30_000,
  fewReadableChars: 100,
  scanImageCoverage: 0.5,
  maxHandwritingItems: 5,
  handwritingDeadlineMs: 180_000,
} as const
