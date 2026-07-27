import React from 'react'
import { Calendar, RotateCcw } from 'lucide-react'

// Local (not UTC) YYYY-MM-DD so the picker matches the user's calendar day
export function ymd(d) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

// Default range: last 7 days (inclusive of today)
export function last7Days() {
  const to = new Date()
  const from = new Date()
  from.setDate(from.getDate() - 7)
  return { from: ymd(from), to: ymd(to) }
}

/**
 * Returns true if `dateVal` (an ISO string / Date) falls within [from, to] inclusive.
 * Empty from/to bounds are treated as open-ended.
 */
export function inRange(dateVal, from, to) {
  if (!dateVal) return false
  const d = new Date(dateVal)
  if (Number.isNaN(d.getTime())) return false
  const day = ymd(d)
  if (from && day < from) return false
  if (to && day > to) return false
  return true
}

export default function DateRangeFilter({ from, to, onChange, onReset }) {
  return (
    <div className="flex items-center gap-2">
      <Calendar className="h-4 w-4 text-slate-400 flex-shrink-0" />
      <input
        type="date"
        value={from || ''}
        max={to || undefined}
        onChange={e => onChange({ from: e.target.value, to })}
        className="border border-slate-200 rounded-lg px-2 py-1.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-300"
      />
      <span className="text-slate-400 text-sm">→</span>
      <input
        type="date"
        value={to || ''}
        min={from || undefined}
        onChange={e => onChange({ from, to: e.target.value })}
        className="border border-slate-200 rounded-lg px-2 py-1.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-300"
      />
      {onReset && (
        <button
          type="button"
          onClick={onReset}
          title="Reset to last 7 days"
          className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  )
}
