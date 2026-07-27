import React from 'react'
import { HelpCircle } from 'lucide-react'
import { useTour } from '../core/hooks/useTour'
import { TOUR_STEPS } from './tourSteps'

export default function TourButton({ pageKey }) {
  const steps = TOUR_STEPS[pageKey] ?? []
  const { startTour, enabled } = useTour(steps)

  if (!enabled || steps.length === 0) return null

  return (
    <button
      onClick={startTour}
      title="Take a guided tour of this page"
      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium border border-indigo-200 text-indigo-600 bg-indigo-50 hover:bg-indigo-100 transition-colors"
    >
      <HelpCircle className="h-4 w-4" />
      Tour
    </button>
  )
}
