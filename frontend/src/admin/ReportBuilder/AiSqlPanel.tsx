/**
 * AiSqlPanel — AI SQL assistant side panel.
 * Used in ReportEditor (SQL mode) and ViewManager (SQL mode).
 */
import React, { useState } from 'react'
import { reportApi } from '../../core/api/reportApi'
import { Bot, Loader2, X } from 'lucide-react'

const HINTS = [
  { emoji: '💰', text: 'Show budget totals by department' },
  { emoji: '📋', text: 'Count pending approvals by form' },
  { emoji: '🏆', text: 'List top 10 budget allocations' },
  { emoji: '📈', text: 'Monthly submission trend this year' },
]

export default function AiSqlPanel({ currentSql, onInsert, onClose }) {
  const [question, setQuestion] = useState('')
  const [result,   setResult]   = useState<any>(null)
  const [error,    setError]    = useState<any>(null)
  const [isAsking, setIsAsking] = useState(false)

  const handleAsk = async () => {
    if (!question.trim()) return
    setIsAsking(true); setError(null); setResult(null)
    try {
      const data = await reportApi.ask({ question, current_sql: currentSql || null })
      setResult(data)
    } catch (e) {
      setError(e.response?.data?.detail || 'AI assistant failed — check server logs')
    } finally {
      setIsAsking(false)
    }
  }

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleAsk() }
  }

  return (
    <div className="w-72 flex-shrink-0 flex flex-col h-full overflow-hidden"
      style={{ borderLeft: '1px solid rgba(139,92,246,0.2)', background: '#fff' }}>

      {/* ── Header — violet gradient ── */}
      <div className="px-4 py-3 flex items-center justify-between flex-shrink-0"
        style={{ background: 'linear-gradient(135deg, #7c3aed 0%, #6366f1 100%)' }}>
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-lg flex items-center justify-center"
            style={{ background: 'rgba(255,255,255,0.2)' }}>
            <Bot className="h-3.5 w-3.5 text-white" />
          </div>
          <span className="text-sm font-bold text-white">SQL Assistant</span>
          <span className="text-[9px] font-black uppercase tracking-widest px-1.5 py-0.5 rounded-full"
            style={{ background: 'rgba(255,255,255,0.2)', color: '#fff', border: '1px solid rgba(255,255,255,0.25)' }}>
            AI
          </span>
        </div>
        <button onClick={onClose}
          className="w-6 h-6 rounded-lg flex items-center justify-center transition-all"
          style={{ color: 'rgba(255,255,255,0.65)' }}
          onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.15)'; e.currentTarget.style.color = '#fff' }}
          onMouseLeave={e => { e.currentTarget.style.background = ''; e.currentTarget.style.color = 'rgba(255,255,255,0.65)' }}>
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* ── Question area ── */}
      <div className="p-3 flex-shrink-0 space-y-2.5"
        style={{ borderBottom: '1px solid rgba(139,92,246,0.1)', background: 'linear-gradient(to bottom, rgba(139,92,246,0.03), #fff)' }}>

        {/* Hint pills — shown when no result yet */}
        {!result && !isAsking && (
          <div className="flex flex-wrap gap-1.5">
            {HINTS.map(h => (
              <button
                key={h.text}
                onClick={() => setQuestion(h.text)}
                className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-1 rounded-full transition-all"
                style={{ background: 'rgba(124,58,237,0.08)', color: '#7c3aed', border: '1px solid rgba(124,58,237,0.15)' }}
                onMouseEnter={e => e.currentTarget.style.background = 'rgba(124,58,237,0.15)'}
                onMouseLeave={e => e.currentTarget.style.background = 'rgba(124,58,237,0.08)'}>
                <span>{h.emoji}</span>
                <span className="truncate max-w-[150px]">{h.text}</span>
              </button>
            ))}
          </div>
        )}

        <textarea
          value={question}
          onChange={e => setQuestion(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={"Ask in plain English…\ne.g. Show total budget by department"}
          rows={3}
          className="w-full text-xs rounded-xl p-2.5 resize-none outline-none transition-all"
          style={{
            border: '1px solid rgba(139,92,246,0.2)',
            color: '#1e293b',
            background: '#fff',
          }}
          onFocus={e => { e.currentTarget.style.borderColor = '#7c3aed'; e.currentTarget.style.boxShadow = '0 0 0 3px rgba(124,58,237,0.1)' }}
          onBlur={e => { e.currentTarget.style.borderColor = 'rgba(139,92,246,0.2)'; e.currentTarget.style.boxShadow = 'none' }}
        />

        <button
          onClick={handleAsk}
          disabled={isAsking || !question.trim()}
          className="w-full flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-bold text-white transition-all disabled:opacity-50 disabled:cursor-not-allowed"
          style={{
            background: 'linear-gradient(135deg, #7c3aed, #6366f1)',
            boxShadow: '0 4px 12px rgba(124,58,237,0.35)',
          }}
          onMouseEnter={e => !e.currentTarget.disabled && (e.currentTarget.style.transform = 'translateY(-1px)')}
          onMouseLeave={e => e.currentTarget.style.transform = ''}>
          {isAsking
            ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Generating…</>
            : <><span className="text-sm">✨</span> Generate SQL</>
          }
        </button>
        <p className="text-[9px] text-slate-400 text-center">↵ Enter to send · Shift+Enter for new line</p>
      </div>

      {/* ── Response area ── */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3">

        {error && (
          <div className="rounded-xl p-3"
            style={{ background: '#fef2f2', border: '1px solid #fecaca' }}>
            <p className="text-xs font-bold text-red-700 mb-0.5">⚠ Error</p>
            <p className="text-xs text-red-600 leading-relaxed">{error}</p>
          </div>
        )}

        {result && (
          <div className="space-y-2">
            {result.explanation && (
              <div className="rounded-xl p-2.5"
                style={{ background: 'linear-gradient(to br, rgba(124,58,237,0.06), rgba(99,102,241,0.04))', border: '1px solid rgba(124,58,237,0.15)' }}>
                <p className="text-[9px] font-black text-violet-600 uppercase tracking-widest mb-1">✦ What this does</p>
                <p className="text-xs text-violet-900 leading-relaxed">{result.explanation}</p>
              </div>
            )}
            <div className="rounded-xl overflow-hidden"
              style={{ border: '1px solid rgba(30,41,59,0.5)', boxShadow: '0 4px 16px rgba(0,0,0,0.2)' }}>
              <div className="flex items-center justify-between px-3 py-1.5"
                style={{ background: 'linear-gradient(to right, #1e293b, #0f172a)' }}>
                <div className="flex items-center gap-1.5">
                  <div className="flex gap-1">
                    <div className="w-2 h-2 rounded-full" style={{ background: 'rgba(239,68,68,0.6)' }} />
                    <div className="w-2 h-2 rounded-full" style={{ background: 'rgba(245,158,11,0.6)' }} />
                    <div className="w-2 h-2 rounded-full" style={{ background: 'rgba(34,197,94,0.6)' }} />
                  </div>
                  <span className="text-[9px] font-mono text-slate-500 uppercase tracking-widest ml-1">sql</span>
                </div>
                <button
                  onClick={() => onInsert(result.sql)}
                  className="text-[10px] font-bold transition-colors flex items-center gap-1 px-2 py-0.5 rounded"
                  style={{ color: '#4ade80', background: 'rgba(74,222,128,0.1)' }}
                  onMouseEnter={e => e.currentTarget.style.background = 'rgba(74,222,128,0.2)'}
                  onMouseLeave={e => e.currentTarget.style.background = 'rgba(74,222,128,0.1)'}>
                  ↑ Insert into editor
                </button>
              </div>
              <pre className="p-3 text-[10px] font-mono whitespace-pre-wrap overflow-x-auto leading-relaxed"
                style={{ background: '#0d1117', color: '#4ade80' }}>
                {result.sql}
              </pre>
            </div>
          </div>
        )}

        {!error && !result && !isAsking && (
          <div className="text-center py-8">
            <div className="w-12 h-12 rounded-2xl flex items-center justify-center mx-auto mb-3"
              style={{ background: 'rgba(124,58,237,0.08)' }}>
              <Bot className="h-6 w-6" style={{ color: 'rgba(124,58,237,0.35)' }} />
            </div>
            <p className="text-xs font-semibold text-slate-500 mb-0.5">Ask anything about your data</p>
            <p className="text-[10px] text-slate-400">I'll generate a SELECT query for you</p>
          </div>
        )}
      </div>
    </div>
  )
}
