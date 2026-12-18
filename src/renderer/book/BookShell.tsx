import type { ReactNode } from 'react'
import { SideTabs } from './SideTabs'
import type { SideTab } from './SideTabs'
import { usePageTurn } from './usePageTurn'

export interface FooterLink {
  readonly label: string
  readonly onClick: () => void
}

/** What one page of the open book shows: its running header, body, page number and an optional previous or next link. */
export interface PageContent {
  readonly header: string
  readonly pageLabel: string
  readonly body: ReactNode
  readonly link?: FooterLink | null
}

export interface Spread {
  readonly left: PageContent
  readonly right: PageContent
}

interface BookShellProps {
  readonly position: number
  readonly tabs: readonly SideTab[]
  readonly spread: Spread
}

export function BookShell({ position, tabs, spread }: BookShellProps) {
  const turn = usePageTurn(position)
  const { left, right } = spread
  return (
    <div className="book">
      <div className="book-boards" aria-hidden="true" />
      <div className="book-spine" aria-hidden="true" />
      <div className="headband top" aria-hidden="true" />
      <div className="headband bottom" aria-hidden="true" />
      <div className="edge-left" aria-hidden="true" />
      <div className="edge-right" aria-hidden="true" />
      <div className="edge-bottom" aria-hidden="true" />
      <SideTabs tabs={tabs} />
      <div className="pages">
        <section className="page left">
          <div className="cap page-running">
            <span>Jessica's Cookbook</span>
            <span>{left.header}</span>
          </div>
          <div className="page-body">
            <div key={turn.count} className="turn">
              {left.body}
            </div>
          </div>
          <div className="page-foot">
            <div>
              {left.link == null ? null : (
                <button type="button" className="add" title={left.link.label} onClick={left.link.onClick}>
                  ‹ {left.link.label}
                </button>
              )}
            </div>
            <span className="page-number">{left.pageLabel}</span>
            <div />
          </div>
        </section>
        <div className="gutter" aria-hidden="true" />
        <section className="page right">
          <div className="cap page-running">
            <span>{right.header}</span>
            <span />
          </div>
          <div className="page-body">
            <div key={turn.count} className="turn">
              {right.body}
            </div>
          </div>
          <div className="page-foot">
            <div />
            <span className="page-number">{right.pageLabel}</span>
            <div className="next">
              {right.link == null ? null : (
                <button type="button" className="add" title={right.link.label} onClick={right.link.onClick}>
                  {right.link.label} ›
                </button>
              )}
            </div>
          </div>
        </section>
      </div>
      <div className="ribbon" aria-hidden="true">
        <div className="ribbon-cloth" />
      </div>
      {turn.direction === null ? null : (
        <div key={turn.count} className={`leaf ${turn.direction}`} aria-hidden="true">
          <span className="face" />
          <span className="face reverse" />
        </div>
      )}
    </div>
  )
}
