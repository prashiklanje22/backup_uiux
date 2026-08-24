import React, { useState } from 'react'
import { Table2, Eye, Zap, Sparkles, HardDrive } from 'lucide-react'
import TableDesigner   from './TableDesigner'
import ViewDesigner    from './ViewDesigner'
import TriggerDesigner from './TriggerDesigner'
import DbAiPanel       from './DbAiPanel'

const TABS = [
  { id: 'tables',   icon: Table2, label: 'Tables',   color: '#10b981' },
  { id: 'views',    icon: Eye,    label: 'Views',    color: '#8b5cf6' },
  { id: 'triggers', icon: Zap,    label: 'Triggers', color: '#d97706' },
]

export default function DbDesigner() {
  const [tab,    setTab]    = useState('tables')
  const [showAi, setShowAi] = useState(false)

  return (
    <div className="flex flex-col h-full overflow-hidden" style={{ background: '#f8fafc' }}>

      {/* ── Header ── */}
      <div className="flex-shrink-0 px-6 py-3 flex items-center justify-between gap-4 relative overflow-hidden"
        style={{ background: 'linear-gradient(135deg,#0f172a 0%,#1e293b 60%,#134e4a 100%)', borderBottom: '1px solid rgba(16,185,129,0.15)' }}>

        {/* Glow */}
        <div className="absolute pointer-events-none"
          style={{ top: -40, right: -30, width: 200, height: 200, borderRadius: '50%',
            background: 'radial-gradient(circle,rgba(16,185,129,0.15),transparent 70%)' }} />

        <div className="relative flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl flex items-center justify-center"
            style={{ background: 'rgba(16,185,129,0.2)', border: '1px solid rgba(16,185,129,0.3)' }}>
            <HardDrive className="h-4 w-4" style={{ color: '#10b981' }} />
          </div>
          <div>
            <h1 className="text-sm font-bold text-white leading-none">Database Designer</h1>
            <p className="text-[10px] mt-0.5" style={{ color: 'rgba(148,163,184,0.65)' }}>
              Design tables & views using field library
            </p>
          </div>
        </div>

        {/* Tab switcher */}
        <div className="relative flex items-center gap-1 p-1 rounded-xl"
          style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.08)' }}>
          {TABS.map(({ id, icon: Icon, label, color }) => (
            <button key={id} onClick={() => setTab(id)}
              className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold transition-all"
              style={tab === id
                ? { background: color, color: '#fff', boxShadow: `0 2px 10px ${color}50` }
                : { color: 'rgba(148,163,184,0.75)' }}>
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>

        {/* AI toggle */}
        <button onClick={() => setShowAi(v => !v)}
          className="relative flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all"
          style={showAi
            ? { background: 'rgba(16,185,129,0.2)', color: '#10b981', border: '1px solid rgba(16,185,129,0.4)' }
            : { background: 'rgba(255,255,255,0.07)', color: 'rgba(148,163,184,0.8)', border: '1px solid rgba(255,255,255,0.08)' }}>
          <Sparkles className="h-3.5 w-3.5" />
          Ask AI
          {!showAi && (
            <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-emerald-400"
              style={{ boxShadow: '0 0 6px rgba(16,185,129,0.8)' }} />
          )}
        </button>
      </div>

      {/* ── Content ── */}
      <div className="flex flex-1 min-h-0">
        <div className="flex-1 min-w-0 overflow-hidden flex flex-col">
          {tab === 'tables'   && <TableDesigner onDesignChange={() => {}} />}
          {tab === 'views'    && <ViewDesigner />}
          {tab === 'triggers' && <TriggerDesigner />}
        </div>

        {/* AI Panel */}
        {showAi && (
          <DbAiPanel
            context={tab}
            onClose={() => setShowAi(false)}
          />
        )}
      </div>
    </div>
  )
}
