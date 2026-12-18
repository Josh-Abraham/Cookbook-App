/** One page of the open book; the book, the spine and the stage are all sized from this. */
export const PAGE_WIDTH = 684
/** Desk room around the book: its boards on the left, the side tabs on the right. */
const STAGE_SIDE_ROOM = 180

/** The fixed size the desk is drawn at (about 16:9); the window shows it scaled to fit. */
export const STAGE_WIDTH = PAGE_WIDTH * 2 + STAGE_SIDE_ROOM
export const STAGE_HEIGHT = 870

const LARGEST_SCALE = 1.5

/** How much to scale the desk so all of it fits the window, growing on big screens up to a limit. */
export function fitScale(viewWidth: number, viewHeight: number): number {
  return Math.min(viewWidth / STAGE_WIDTH, viewHeight / STAGE_HEIGHT, LARGEST_SCALE)
}
