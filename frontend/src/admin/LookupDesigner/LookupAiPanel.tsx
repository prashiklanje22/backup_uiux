import React, { useState, useRef, useEffect } from 'react'
import { Loader2, X, Send, Sparkles, Play, AlertCircle, CheckCircle2, Wand2, ChevronRight, Zap, Database, Filter, ArrowUp, Code2 } from 'lucide-react'
import client from '../../core/api/client'

const HINTS = [
  { icon: Database, text: 'Show offices filtered by department',     label: 'Filtered list',  color: 'blue'   },
  { icon: Filter,   text: 'Budget heads by type with code and name', label: 'Typed list',     color: 'violet' },
  { icon: Sparkles, text: 'Active financial years, newest first',    label: 'Ordered list',   color: 'purple' },
  { icon: Zap,      text: 'Users with full name, filtered by role',  label: 'User lookup',    color: 'indigo' },
]

const HINT_COLORS = {
  blue:   { bg: '#eff6ff', border: '#bfdbfe', icon: '#3b82f6' },
  violet: { bg: '#f5f3ff', border: '#ddd6fe', icon: '#7c3aed' },
  purple: { bg: '#faf5ff', border: '#e9d5ff', icon: '#9333ea' },
  indigo: { bg: '#eef2ff', border: '#c7d2fe', icon: '#4f46e5' },
}

function TypingDots() {
  return (
    <div className="flex items-center gap-1 px-1 py-0.5">
      {[0, 1, 2].map(i => (
        <span key={i} className="w-2 h-2 rounded-full bg-violet-400"
          style={{ animation: `aiBounce 1.2s ease-in-out ${i * 0.2}s infinite` }} />
      ))}
      <style>{`@keyframes aiBounce{0%,80%,100%{transform:translateY(0);opacity:.5}40%{transform:translateY(-5px);opacity:1}}`}</style>
    </div>
  )
}

function AiAvatar() {
  return (
    <div className="w-6 h-6 rounded-lg flex items-center justify-center flex-shrink-0"
      style={{ background: 'linear-gradient(135deg,#7c3aed,#6d28d9)', boxShadow: '0 2px 8px rgba(124,58,237,0.35)' }}>
      <Sparkles className="h-3.5 w-3.5 text-white" />
    </div>
  )
}

export default function LookupAiPanel({ currentSql, onInsert, onClose }) {
  const [messages, setMessages]   = useState<any[]>([])
  const [input, setInput]         = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [runState, setRunState]   = useState<any>({})
  const bottomRef                 = useRef<any>(null)
  const inputRef                  = useRef<any>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, isLoading])

  const getHistory = () => messages.map(m => ({
    role: m.role,
    content: m.role === 'user'
      ? m.text
      : m.result
        ? JSON.stringify({ sql: m.result.sql, explanation: m.result.explanation })
        : m.text,
  }))

  const handleRun = async (sql, msgIdx) => {
    setRunState(prev => ({ ...prev, [msgIdx]: { loading: true, rows: null, error: null } }))
    try {
      const res = await client.post('/lookup-admin/run-sql', { sql, params: {} })
      setRunState(prev => ({ ...prev, [msgIdx]: { loading: false, rows: res.data.rows, error: null } }))
    } catch (e) {
      setRunState(prev => ({ ...prev, [msgIdx]: { loading: false, rows: null, error: e.response?.data?.detail || 'Run failed' } }))
    }
  }

  const handleSend = async (overrideText?: any) => {
    const q = (overrideText ?? input).trim()
    if (!q || isLoading) return
    setMessages(prev => [...prev, { role: 'user', text: q }])
    setInput('')
    setIsLoading(true)
    try {
      const res = await client.post('/lookup-admin/ask', {
        question: q, current_sql: currentSql || null, conversation_history: getHistory(),
      })
      setMessages(prev => [...prev, { role: 'assistant', text: res.data.explanation, result: res.data }])
    } catch (e) {
      setMessages(prev => [...prev, { role: 'assistant', text: e.response?.data?.detail || 'AI assistant failed', isError: true }])
    } finally {
      setIsLoading(false)
      inputRef.current?.focus()
    }
  }

  return (
    <div className="w-80 flex-shrink-0 flex flex-col overflow-hidden h-full bg-white"
      style={{ borderLeft: '1px solid #e9d5ff' }}>

      {/* ── Header ──────────────────────────────────────────────────────── */}
      <div className="px-4 py-3 flex items-center justify-between flex-shrink-0"
        style={{ background: 'linear-gradient(135deg,#7c3aed 0%,#6d28d9 100%)', boxShadow: '0 2px 12px rgba(109,40,217,0.25)' }}>
        <div className="flex items-center gap-2.5">
          <div className="relative">
            <div className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center">
              <Sparkles className="h-4 w-4 text-white" />
            </div>
            <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-violet-700" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-bold text-white">Ask AI</span>
              <span className="text-[9px] bg-white/20 text-white px-1.5 py-0.5 rounded-full font-bold tracking-wider">BETA</span>
            </div>
            <p className="text-[10px] text-violet-200">SQL query generator</p>
          </div>
        </div>
        <button onClick={onClose}
          className="w-7 h-7 rounded-lg flex items-center justify-center text-white/70 hover:text-white hover:bg-white/15 transition-all">
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* ── Chat area ───────────────────────────────────────────────────── */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-4 min-h-0 bg-slate-50"
        style={{ scrollbarWidth: 'thin', scrollbarColor: '#ddd6fe transparent' }}>

        {/* Empty state */}
        {messages.length === 0 && !isLoading && (
          <div className="py-1 space-y-4">
            {/* Hero card */}
            <div className="rounded-2xl p-4 text-center"
              style={{ background: 'linear-gradient(135deg,#f5f3ff 0%,#ede9fe 100%)', border: '1px solid #ddd6fe' }}>
              <div className="w-12 h-12 rounded-2xl mx-auto mb-3 flex items-center justify-center"
                style={{ background: 'linear-gradient(135deg,#7c3aed,#6d28d9)', boxShadow: '0 6px 20px rgba(124,58,237,0.3)' }}>
                <Sparkles className="h-6 w-6 text-white" />
              </div>
              <p className="text-sm font-bold text-violet-900 mb-1">SQL Query Generator</p>
              <p className="text-[11px] text-violet-600 leading-relaxed">
                Describe your dropdown in plain English.<br />
                AI writes SQL with{' '}
                <code className="bg-violet-100 text-violet-700 px-1.5 py-0.5 rounded font-mono text-[10px]">:param</code>
                {' '}placeholders.
              </p>
            </div>

            {/* Refactor chip — visible only when SQL exists */}
            {currentSql && (
              <button onClick={() => handleSend('Refactor and improve this SQL, add proper search and filtering')}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl border bg-white text-left transition-all hover:border-violet-300 hover:shadow-sm group"
                style={{ borderColor: '#ddd6fe', boxShadow: '0 1px 4px rgba(0,0,0,0.05)' }}>
                <div className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 bg-violet-50">
                  <Wand2 className="h-3.5 w-3.5 text-violet-600" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[11px] font-semibold text-violet-800">Refactor current SQL</p>
                  <p className="text-[10px] text-slate-400 font-mono truncate">{currentSql.split('\n')[0].slice(0, 38)}…</p>
                </div>
                <ChevronRight className="h-3.5 w-3.5 text-violet-400 flex-shrink-0 group-hover:translate-x-0.5 transition-transform" />
              </button>
            )}

            {/* Hint cards */}
            <div>
              <p className="text-[9px] text-slate-400 uppercase tracking-widest font-bold mb-2 px-0.5">
                {currentSql ? 'Or try a prompt' : 'Try an example'}
              </p>
              <div className="space-y-1.5">
                {HINTS.map(({ icon: Icon, text, label, color }) => {
                  const c = HINT_COLORS[color]
                  return (
                    <button key={text} onClick={() => handleSend(text)}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl border text-left transition-all hover:shadow-sm bg-white"
                      style={{ borderColor: c.border }}
                      onMouseEnter={e => { e.currentTarget.style.background = c.bg }}
                      onMouseLeave={e => { e.currentTarget.style.background = '#ffffff' }}>
                      <div className="w-6 h-6 rounded-lg flex items-center justify-center flex-shrink-0"
                        style={{ background: c.bg }}>
                        <Icon className="h-3 w-3" style={{ color: c.icon }} />
                      </div>
                      <p className="flex-1 text-[10px] text-slate-600 leading-relaxed truncate">"{text}"</p>
                      <span className="text-[8px] font-semibold px-1.5 py-0.5 rounded-full flex-shrink-0"
                        style={{ background: c.bg, color: c.icon, border: `1px solid ${c.border}` }}>
                        {label}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        )}

        {/* Messages */}
        {messages.map((msg, i) => (
          <div key={i}>
            {msg.role === 'user' ? (
              <div className="flex justify-end">
                <div className="max-w-[85%] px-3.5 py-2.5 rounded-2xl rounded-tr-sm text-xs leading-relaxed text-white font-medium"
                  style={{ background: 'linear-gradient(135deg,#7c3aed,#6d28d9)', boxShadow: '0 3px 12px rgba(109,40,217,0.25)' }}>
                  {msg.text}
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <AiAvatar />
                  <span className="text-[10px] font-bold text-violet-600 uppercase tracking-wide">AI</span>
                </div>

                {/* Explanation bubble */}
                <div className={`ml-2 rounded-xl rounded-tl-sm p-3 text-xs leading-relaxed ${
                  msg.isError
                    ? 'bg-red-50 border border-red-200 text-red-700'
                    : 'bg-white border border-slate-200 text-slate-700 shadow-sm'
                }`}>
                  {msg.isError && <AlertCircle className="h-3.5 w-3.5 text-red-500 inline mr-1.5 -mt-0.5" />}
                  {msg.text}
                </div>

                {/* Param notes */}
                {msg.result?.param_notes && (
                  <div className="ml-2 rounded-xl p-3 text-xs leading-relaxed bg-amber-50 border border-amber-200">
                    <p className="text-[9px] font-bold text-amber-600 uppercase tracking-widest mb-1.5">Parameters</p>
                    <p className="text-amber-800 whitespace-pre-line">{msg.result.param_notes}</p>
                  </div>
                )}

                {/* SQL block */}
                {msg.result?.sql && (() => {
                  const rs = runState[i] || {}
                  return (
                    <div className="ml-2 rounded-xl overflow-hidden border border-slate-200 shadow-sm">
                      {/* Toolbar */}
                      <div className="flex items-center justify-between px-3 py-1.5 bg-slate-100 border-b border-slate-200">
                        <div className="flex items-center gap-1.5">
                          <Code2 className="h-3 w-3 text-slate-400" />
                          <span className="text-[9px] font-bold text-slate-500 uppercase tracking-widest">SQL</span>
                        </div>
                        <div className="flex items-center gap-0.5">
                          <button onClick={() => handleRun(msg.result.sql, i)} disabled={rs.loading}
                            className="flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold text-sky-600 hover:bg-sky-50 transition-colors disabled:opacity-40">
                            {rs.loading ? <Loader2 className="h-3 w-3 animate-spin" /> : <Play className="h-3 w-3" />}
                            Run
                          </button>
                          <button onClick={() => { setInput('Refine: '); inputRef.current?.focus() }} disabled={isLoading}
                            className="flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold text-violet-600 hover:bg-violet-50 transition-colors disabled:opacity-40">
                            <Wand2 className="h-3 w-3" /> Refine
                          </button>
                          <button onClick={() => onInsert(msg.result.sql)}
                            className="flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-bold text-emerald-600 hover:bg-emerald-50 transition-colors">
                            <ArrowUp className="h-3 w-3" /> Use
                          </button>
                        </div>
                      </div>
                      {/* Code */}
                      <pre className="px-3 py-2.5 text-[10px] font-mono whitespace-pre-wrap overflow-x-auto leading-relaxed max-h-44 text-violet-900 bg-violet-50">
                        {msg.result.sql}
                      </pre>
                      {/* Run error */}
                      {rs.error && (
                        <div className="flex items-start gap-1.5 px-3 py-2 border-t border-red-100 bg-red-50">
                          <AlertCircle className="h-3 w-3 text-red-400 flex-shrink-0 mt-0.5" />
                          <p className="text-[10px] text-red-600 font-mono">{rs.error}</p>
                        </div>
                      )}
                      {/* Run results */}
                      {rs.rows != null && !rs.error && (
                        <div className="border-t border-slate-200 bg-white">
                          <div className="flex items-center gap-1.5 px-3 py-1.5 border-b border-slate-100">
                            <CheckCircle2 className="h-3 w-3 text-emerald-500" />
                            <span className="text-[10px] text-slate-500">{rs.rows.length} row{rs.rows.length !== 1 ? 's' : ''}</span>
                          </div>
                          {rs.rows.length > 0 && (
                            <div className="overflow-x-auto max-h-36">
                              <table className="min-w-full text-[10px]">
                                <thead className="bg-slate-50">
                                  <tr>
                                    {Object.keys(rs.rows[0]).map(k => (
                                      <th key={k} className="px-2.5 py-1.5 text-left text-violet-700 font-bold whitespace-nowrap border-b border-slate-100">{k}</th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody>
                                  {rs.rows.map((row, ri) => (
                                    <tr key={ri} className="hover:bg-slate-50 transition-colors border-b border-slate-50">
                                      {Object.values(row).map((v, vi) => (
                                        <td key={vi} className="px-2.5 py-1.5 text-slate-600 whitespace-nowrap max-w-[110px] truncate font-mono">
                                          {v === null ? <span className="text-slate-300 italic">null</span> : String(v)}
                                        </td>
                                      ))}
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })()}
              </div>
            )}
          </div>
        ))}

        {/* Typing indicator */}
        {isLoading && (
          <div className="flex items-start gap-2">
            <AiAvatar />
            <div className="px-3 py-2.5 rounded-xl rounded-tl-sm bg-white border border-slate-200 shadow-sm">
              <TypingDots />
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* ── Input area ──────────────────────────────────────────────────── */}
      <div className="flex-shrink-0 p-3 bg-white space-y-2"
        style={{ borderTop: '1px solid #e9d5ff' }}>
        {messages.length > 0 && !isLoading && (
          <p className="text-[10px] text-slate-400 text-center">AI remembers this conversation</p>
        )}
        <div className="flex gap-2 items-end">
          <div className="flex-1 rounded-xl overflow-hidden border border-violet-200 focus-within:border-violet-400 focus-within:ring-2 focus-within:ring-violet-100 transition-all bg-white">
            <textarea
              ref={inputRef}
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend() } }}
              placeholder={messages.length > 0 ? 'Refine or ask a follow-up…' : 'Describe your dropdown…'}
              rows={2}
              disabled={isLoading}
              className="w-full bg-transparent text-xs text-slate-700 placeholder-slate-400 p-2.5 resize-none outline-none disabled:opacity-50"
            />
          </div>
          <button onClick={() => handleSend()} disabled={isLoading || !input.trim()}
            className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 transition-all disabled:opacity-30"
            style={{
              background: input.trim() && !isLoading ? 'linear-gradient(135deg,#7c3aed,#6d28d9)' : '#ede9fe',
              boxShadow: input.trim() && !isLoading ? '0 4px 12px rgba(109,40,217,0.35)' : 'none',
            }}>
            {isLoading
              ? <Loader2 className="h-4 w-4 text-violet-400 animate-spin" />
              : <Send className={`h-3.5 w-3.5 ${input.trim() ? 'text-white' : 'text-violet-400'}`} />}
          </button>
        </div>
        <p className="text-[9px] text-slate-400 text-center">⏎ Send · ⇧⏎ New line</p>
      </div>
    </div>
  )
}
