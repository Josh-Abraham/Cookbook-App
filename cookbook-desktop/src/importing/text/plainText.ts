import { collapseWhitespace } from '../text'

export const PAGE_BREAK = '\f'

const INVISIBLE = /[\u0000-\u0008\u000b\u000e-\u001f\u007f​-‍⁠﻿]/g

/** One line of plain text: invisible characters dropped, whitespace collapsed. Unlike HTML text, "<" and "&" stay as written. */
export function plainLine(raw: string): string {
  return collapseWhitespace(raw.replace(INVISIBLE, ''))
}

/** Pages split at form feeds, each page a list of normalized lines (blank lines kept as ""). */
export function splitPages(text: string): string[][] {
  return text.split(PAGE_BREAK).map((page) => page.split(/\r\n|\r|\n/).map(plainLine))
}
