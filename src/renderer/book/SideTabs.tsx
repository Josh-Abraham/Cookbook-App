import { placeTabs } from './tabOverlap'

export interface SideTab {
  readonly key: string
  readonly label: string
  readonly color: string
  readonly current: boolean
  readonly onOpen: () => void
}

interface SideTabsProps {
  readonly tabs: readonly SideTab[]
}

export function SideTabs({ tabs }: SideTabsProps) {
  const placements = placeTabs(
    tabs.length,
    tabs.findIndex((tab) => tab.current),
  )
  return (
    <div className="tabs-column">
      {tabs.map((tab, index) => {
        const placement = placements[index]
        return (
          <button
            key={tab.key}
            type="button"
            className="tab"
            aria-current={tab.current ? 'page' : undefined}
            style={{ background: tab.color, marginTop: placement?.marginTop, zIndex: placement?.zIndex }}
            onClick={tab.onOpen}
          >
            {tab.label}
          </button>
        )
      })}
    </div>
  )
}
