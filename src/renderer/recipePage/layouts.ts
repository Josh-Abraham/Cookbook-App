import type { RecipeLayout } from '../../recipes'

export type BlockKind = 'title' | 'picture' | 'ingredients' | 'method' | 'notes' | 'flow'

export type NoteStyle = 'printed' | 'card' | 'sticky'

export interface BlockOptions {
  readonly size?: number
  readonly cols?: number
  readonly align?: 'center'
  readonly overlay?: true
}

/** A block placed on a page; x, y, width and height are percentages of the page's text area. */
export interface Block {
  readonly kind: BlockKind
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
  readonly options: BlockOptions
}

export interface PageLayout {
  readonly id: RecipeLayout
  readonly name: string
  readonly notes: NoteStyle
  readonly left: readonly Block[]
  readonly right: readonly Block[]
}

function block(kind: BlockKind, x: number, y: number, width: number, height: number, options: BlockOptions = {}): Block {
  return { kind, x, y, width, height, options }
}

export const LAYOUTS: Readonly<Record<RecipeLayout, PageLayout>> = {
  sidebar: {
    id: 'sidebar',
    name: 'Ingredients beside the method',
    notes: 'printed',
    left: [block('picture', 0, 0, 100, 64), block('notes', 0, 70, 100, 30)],
    right: [block('title', 0, 0, 100, 18), block('ingredients', 0, 22, 34, 78, { size: 15 }), block('method', 39, 22, 61, 78, { size: 16 })],
  },
  standard: {
    id: 'standard',
    name: 'Standard: ingredients, then method',
    notes: 'printed',
    left: [block('picture', 0, 0, 100, 66), block('notes', 0, 72, 100, 28)],
    right: [block('title', 0, 0, 100, 17), block('ingredients', 0, 20, 100, 33, { size: 16 }), block('method', 0, 56, 100, 44, { size: 16 })],
  },
  across: {
    id: 'across',
    name: 'Ingredients across the top',
    notes: 'sticky',
    left: [block('picture', 0, 0, 100, 66), block('notes', 0, 72, 100, 28)],
    right: [block('title', 0, 0, 100, 16), block('ingredients', 0, 19, 100, 27, { cols: 2, size: 15 }), block('method', 0, 49, 100, 51, { size: 16 })],
  },
  spread: {
    id: 'spread',
    name: 'Recipe across both pages',
    notes: 'printed',
    left: [block('title', 0, 0, 100, 18), block('ingredients', 0, 22, 100, 50, { size: 17 }), block('picture', 0, 76, 100, 24)],
    right: [block('method', 0, 0, 100, 80, { size: 18 }), block('notes', 0, 84, 100, 16)],
  },
  photo: {
    id: 'photo',
    name: 'Photo facing the recipe',
    notes: 'card',
    left: [block('picture', 0, 0, 100, 100, { overlay: true })],
    right: [block('ingredients', 0, 0, 36, 62, { size: 15 }), block('notes', 0, 66, 36, 34), block('method', 41, 0, 59, 100, { size: 16 })],
  },
  opener: {
    id: 'opener',
    name: 'Title page with hero photo',
    notes: 'card',
    left: [block('title', 0, 30, 100, 24, { align: 'center', size: 46 }), block('notes', 10, 60, 80, 30)],
    right: [block('picture', 0, 0, 100, 36), block('ingredients', 0, 40, 34, 60, { size: 15 }), block('method', 39, 40, 61, 60, { size: 15 })],
  },
  encyclopedia: {
    id: 'encyclopedia',
    name: 'Two-column encyclopedia',
    notes: 'printed',
    left: [block('picture', 0, 0, 100, 60), block('notes', 0, 66, 100, 34)],
    right: [block('title', 0, 0, 100, 13), block('flow', 0, 16, 100, 84)],
  },
}

/** The layouts in the order the picker offers them. */
export const LAYOUT_LIST: readonly PageLayout[] = Object.values(LAYOUTS)
