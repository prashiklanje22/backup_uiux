import { useRef } from 'react'
import { driver } from 'driver.js'
import 'driver.js/dist/driver.css'
import featureFlags from '../../config/featureFlags'

export function useTour(steps) {
  const driverRef = useRef<any>(null)

  const startTour = () => {
    if (!featureFlags.ENABLE_TOUR || !steps?.length) return

    // Destroy previous instance if any
    driverRef.current?.destroy()

    driverRef.current = driver({
      showProgress: true,
      animate: true,
      overlayOpacity: 0.45,
      smoothScroll: true,
      allowClose: true,
      // @ts-ignore allowHTML is a valid driver.js runtime option missing from its Config type
      allowHTML: true,
      stagePadding: 8,
      stageRadius: 10,
      popoverClass: 'gfp-tour-popover',
      progressText: 'Step {{current}} of {{total}}',
      nextBtnText: 'Next →',
      prevBtnText: '← Back',
      doneBtnText: '✓ Done',
      steps,
    })

    driverRef.current.drive()
  }

  return { startTour, enabled: featureFlags.ENABLE_TOUR }
}
