/** Narrowest and widest a single page of the open book gets drawn. */
const MIN_PAGE_WIDTH = 550
const MAX_PAGE_WIDTH = 684
/** Desk room around the book: its boards on the left, the side tabs on the right. */
const STAGE_SIDE_ROOM = 180

export const STAGE_HEIGHT = 870

const LARGEST_SCALE = 1.5

export interface StageFit {
  /** One page of the open book; the book, the spine and the stage are all sized from this. */
  readonly pageWidth: number
  readonly stageWidth: number
  readonly scale: number
}

/** The desk's page width follows the window's shape, then the desk is scaled to fit, growing on big screens up to a limit. */
export function fitStage(viewWidth: number, viewHeight: number): StageFit {
  const wantedPageWidth = ((viewWidth / viewHeight) * STAGE_HEIGHT - STAGE_SIDE_ROOM) / 2
  const pageWidth = Math.min(Math.max(wantedPageWidth, MIN_PAGE_WIDTH), MAX_PAGE_WIDTH)
  const stageWidth = pageWidth * 2 + STAGE_SIDE_ROOM
  return { pageWidth, stageWidth, scale: Math.min(viewWidth / stageWidth, viewHeight / STAGE_HEIGHT, LARGEST_SCALE) }
}
