/** The fixed size the desk is drawn at; the window shows it scaled to fit. */
export const STAGE_WIDTH = 1280
export const STAGE_HEIGHT = 870

const LARGEST_SCALE = 1.5

/** How much to scale the desk so all of it fits the window, growing on big screens up to a limit. */
export function fitScale(viewWidth: number, viewHeight: number): number {
  return Math.min(viewWidth / STAGE_WIDTH, viewHeight / STAGE_HEIGHT, LARGEST_SCALE)
}
