const TAB_HEIGHT = 88
const TAB_COLUMN_HEIGHT = 708
const ROOMY_TAB_STEP = 92
const CURRENT_TAB_LEVEL = 50

export interface TabPlacement {
  readonly marginTop: number
  readonly zIndex: number
}

/** Tabs keep their full size; once they do not fit the column, each one tucks under the next, and the current one comes to the front. */
export function placeTabs(tabCount: number, currentIndex: number): TabPlacement[] {
  const step = Math.min(ROOMY_TAB_STEP, (TAB_COLUMN_HEIGHT - TAB_HEIGHT) / (tabCount - 1))
  return Array.from({ length: tabCount }, (_, index) => ({
    marginTop: index === 0 ? 0 : step - TAB_HEIGHT,
    zIndex: index === currentIndex ? CURRENT_TAB_LEVEL : index + 1,
  }))
}
