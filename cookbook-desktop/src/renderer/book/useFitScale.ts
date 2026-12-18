import { useEffect, useState } from 'react'
import { fitStage } from './fitScale'
import type { StageFit } from './fitScale'

/** The desk's page width and scale for the current window size, kept up to date as the window is resized. */
export function useFitScale(): StageFit {
  const [fit, setFit] = useState(() => fitStage(window.innerWidth, window.innerHeight))
  useEffect(() => {
    const update = (): void => setFit(fitStage(window.innerWidth, window.innerHeight))
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [])
  return fit
}
