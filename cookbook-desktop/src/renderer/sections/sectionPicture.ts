import breakfasts from '../assets/sections/breakfasts.jpg'
import cocktails from '../assets/sections/cocktails.jpg'
import desserts from '../assets/sections/desserts.jpg'
import holiday from '../assets/sections/holiday.jpg'
import mains from '../assets/sections/mains.jpg'
import sides from '../assets/sections/sides.jpg'
import soups from '../assets/sections/soups.jpg'

interface PicturedSection {
  readonly name: string
  readonly imageUrl: string | null
}

const BUNDLED_PICTURES: Readonly<Record<string, string>> = {
  Breakfasts: breakfasts,
  'Soups & Salads': soups,
  Sides: sides,
  Mains: mains,
  'Desserts & Baked Goods': desserts,
  'Holiday Bakes': holiday,
  Cocktails: cocktails,
}

/** The section's own picture, else the bundled one for a seeded section, else none. */
export function sectionPicture(section: PicturedSection): string | null {
  return section.imageUrl ?? BUNDLED_PICTURES[section.name] ?? null
}
