import { useEffect, useState } from 'react'
import { fitScale } from './fitScale'

/** The desk's scale for the current window size, kept up to date as the window is resized. */
export function useFitScale(): number {
  const [scale, setScale] = useState(() => fitScale(window.innerWidth, window.innerHeight))
  useEffect(() => {
    const update = (): void => setScale(fitScale(window.innerWidth, window.innerHeight))
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [])
  return scale
}
