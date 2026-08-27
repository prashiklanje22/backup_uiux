import React from 'react'
import { RotateCcw } from 'lucide-react'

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
      <input
        type="date"
        value={from || ''}
        max={to || undefined}
        onChange={e => onChange({ from: e.target.value, to })}
        className="input w-auto py-1.5"
        style={{ background: 'var(--card-bg)', borderColor: 'var(--card-border)' }}
      />
      <span className="text-sm" style={{ color: 'var(--content-text-muted)' }}>→</span>
      <input
        type="date"
        value={to || ''}
        min={from || undefined}
        onChange={e => onChange({ from, to: e.target.value })}
        className="input w-auto py-1.5"
        style={{ background: 'var(--card-bg)', borderColor: 'var(--card-border)' }}
      />
      {onReset && (
        <button
          type="button"
          onClick={onReset}
          title="Reset to last 7 days"
          className="p-1.5 rounded-lg transition-colors"
          style={{ color: 'var(--content-text-muted)' }}
          onMouseEnter={e => { e.currentTarget.style.color = 'var(--nav-active-text)'; e.currentTarget.style.background = 'var(--nav-active-bg)' }}
          onMouseLeave={e => { e.currentTarget.style.color = 'var(--content-text-muted)'; e.currentTarget.style.background = '' }}
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  )
}
