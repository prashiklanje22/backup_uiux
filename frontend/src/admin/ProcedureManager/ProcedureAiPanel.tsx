import React, { useState, useRef, useEffect } from 'react'
import { Loader2, X, Send, Sparkles, AlertCircle, Wand2, ChevronRight, ArrowUp, Code2, Zap, Database, RotateCcw } from 'lucide-react'
import client from '../../core/api/client'

const HINTS = [
  { text: 'Insert N inventory rows based on a quantity field', label: 'Bulk insert' },
  { text: 'Update budget balance after a form is approved',    label: 'Balance update' },
  { text: 'Copy record fields to an audit log table',          label: 'Audit log' },
  { text: 'Create ledger entries for each line item',          label: 'Ledger entries' },
]

function TypingDots() {
  return (
    <div className="flex items-center gap-1 px-1 py-0.5">
      {[0, 1, 2].map(i => (
        <span key={i} className="w-2 h-2 rounded-full bg-indigo-400"
          style={{ animation: `procBounce 1.2s ease-in-out ${i * 0.2}s infinite` }} />
      ))}
      <style>{`@keyframes procBounce{0%,80%,100%{transform:translateY(0);opacity:.5}40%{transform:translateY(-5px);opacity:1}}`}</style>
    </div>
  )
}

function AiAvatar() {
  return (
    <div className="w-6 h-6 rounded-lg flex items-center justify-center flex-shrink-0"
      style={{ background: 'linear-gradient(135deg,#4f46e5,#4338ca)', boxShadow: '0 2px 8px rgba(79,70,229,0.35)' }}>
      <Sparkles className="h-3.5 w-3.5 text-white" />
    </div>
  )
}

export default function ProcedureAiPanel({ currentSql, onInsert, onClose }) {
  const [messages, setMessages]   = useState<any[]>([])
  const [input, setInput]         = useState('')
  const [isLoading, setIsLoading] = useState(false)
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

  const handleSend = async (overrideText?: any) => {
    const q = (overrideText ?? input).trim()
    if (!q || isLoading) return
    setMessages(prev => [...prev, { role: 'user', text: q }])
    setInput('')
    setIsLoading(true)
    try {
      const res = await client.post('/admin/procedures/ask', {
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
      style={{ borderLeft: '1px solid #c7d2fe' }}>

      {/* Header */}
      <div className="px-4 py-3 flex items-center justify-between flex-shrink-0"
        style={{ background: 'linear-gradient(135deg,#4f46e5 0%,#4338ca 100%)', boxShadow: '0 2px 12px rgba(67,56,202,0.25)' }}>
        <div className="flex items-center gap-2.5">
          <div className="relative">
            <div className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center">
              <Sparkles className="h-4 w-4 text-white" />
            </div>
            <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-indigo-700" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-bold text-white">Ask AI</span>
              <span className="text-[9px] bg-white/20 text-white px-1.5 py-0.5 rounded-full font-bold tracking-wider">BETA</span>
            </div>
            <p className="text-[10px] text-indigo-200">Procedure generator</p>
          </div>
        </div>
        <button onClick={onClose}
          className="w-7 h-7 rounded-lg flex items-center justify-center text-white/70 hover:text-white hover:bg-white/15 transition-all">
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Chat area */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-4 min-h-0 bg-slate-50"
        style={{ scrollbarWidth: 'thin', scrollbarColor: '#c7d2fe transparent' }}>

        {messages.length === 0 && !isLoading && (
          <div className="py-1 space-y-4">
            {/* Hero */}
            <div className="rounded-2xl p-4 text-center"
              style={{ background: 'linear-gradient(135deg,#eef2ff 0%,#e0e7ff 100%)', border: '1px solid #c7d2fe' }}>
              <div className="w-12 h-12 rounded-2xl mx-auto mb-3 flex items-center justify-center"
                style={{ background: 'linear-gradient(135deg,#4f46e5,#4338ca)', boxShadow: '0 6px 20px rgba(67,56,202,0.3)' }}>
                <Code2 className="h-6 w-6 text-white" />
              </div>
              <p className="text-sm font-bold text-indigo-900 mb-1">Procedure Generator</p>
              <p className="text-[11px] text-indigo-600 leading-relaxed">
                Describe your procedure logic.<br />
                AI writes a complete{' '}
                <code className="bg-indigo-100 text-indigo-700 px-1.5 py-0.5 rounded font-mono text-[10px]">CREATE OR REPLACE</code>.
              </p>
            </div>

            {/* Refactor chip */}
            {currentSql && (
              <button onClick={() => handleSend('Refactor and improve this procedure')}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl border bg-white text-left transition-all hover:border-indigo-300 hover:shadow-sm group"
                style={{ borderColor: '#c7d2fe', boxShadow: '0 1px 4px rgba(0,0,0,0.05)' }}>
                <div className="w-7 h-7 rounded-lg bg-indigo-50 flex items-center justify-center flex-shrink-0">
                  <Wand2 className="h-3.5 w-3.5 text-indigo-600" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[11px] font-semibold text-indigo-800">Refactor current SQL</p>
                  <p className="text-[10px] text-slate-400 font-mono truncate">{currentSql.split('\n')[0].slice(0, 38)}…</p>
                </div>
                <ChevronRight className="h-3.5 w-3.5 text-indigo-400 flex-shrink-0 group-hover:translate-x-0.5 transition-transform" />
              </button>
            )}

            {/* Hints */}
            <div>
              <p className="text-[9px] text-slate-400 uppercase tracking-widest font-bold mb-2 px-0.5">
                {currentSql ? 'Or try a prompt' : 'Try an example'}
              </p>
              <div className="space-y-1.5">
                {HINTS.map(({ text, label }) => (
                  <button key={text} onClick={() => handleSend(text)}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl border bg-white text-left transition-all hover:bg-indigo-50 hover:border-indigo-200 hover:shadow-sm"
                    style={{ borderColor: '#e0e7ff' }}>
                    <div className="w-6 h-6 rounded-lg bg-indigo-50 flex items-center justify-center flex-shrink-0">
                      <Database className="h-3 w-3 text-indigo-500" />
                    </div>
                    <p className="flex-1 text-[10px] text-slate-600 leading-relaxed truncate">"{text}"</p>
                    <span className="text-[8px] font-semibold px-1.5 py-0.5 rounded-full flex-shrink-0 bg-indigo-50 text-indigo-500 border border-indigo-100">
                      {label}
                    </span>
                  </button>
                ))}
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
                  style={{ background: 'linear-gradient(135deg,#4f46e5,#4338ca)', boxShadow: '0 3px 12px rgba(67,56,202,0.25)' }}>
                  {msg.text}
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <AiAvatar />
                  <span className="text-[10px] font-bold text-indigo-600 uppercase tracking-wide">AI</span>
                </div>
                <div className={`ml-2 rounded-xl rounded-tl-sm p-3 text-xs leading-relaxed ${
                  msg.isError
                    ? 'bg-red-50 border border-red-200 text-red-700'
                    : 'bg-white border border-slate-200 text-slate-700 shadow-sm'
                }`}>
                  {msg.isError && <AlertCircle className="h-3.5 w-3.5 text-red-500 inline mr-1.5 -mt-0.5" />}
                  {msg.text}
                </div>

                {msg.result?.sql && (
                  <div className="ml-2 rounded-xl overflow-hidden border border-slate-200 shadow-sm">
                    <div className="flex items-center justify-between px-3 py-1.5 bg-slate-100 border-b border-slate-200">
                      <div className="flex items-center gap-1.5">
                        <Code2 className="h-3 w-3 text-slate-400" />
                        <span className="text-[9px] font-bold text-slate-500 uppercase tracking-widest">SQL</span>
                      </div>
                      <div className="flex items-center gap-0.5">
                        <button onClick={() => { setInput('Refine: '); inputRef.current?.focus() }} disabled={isLoading}
                          className="flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold text-indigo-600 hover:bg-indigo-50 transition-colors disabled:opacity-40">
                          <Wand2 className="h-3 w-3" /> Refine
                        </button>
                        <button onClick={() => onInsert(msg.result.sql)}
                          className="flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-bold text-emerald-600 hover:bg-emerald-50 transition-colors">
                          <ArrowUp className="h-3 w-3" /> Use
                        </button>
                      </div>
                    </div>
                    <pre className="px-3 py-2.5 text-[10px] font-mono whitespace-pre-wrap overflow-x-auto leading-relaxed max-h-52 text-indigo-900 bg-indigo-50">
                      {msg.result.sql}
                    </pre>
                  </div>
                )}
              </div>
            )}
          </div>
        ))}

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

      {/* Input */}
      <div className="flex-shrink-0 p-3 bg-white space-y-2"
        style={{ borderTop: '1px solid #c7d2fe' }}>
        {messages.length > 0 && !isLoading && (
          <p className="text-[10px] text-slate-400 text-center">AI remembers this conversation</p>
        )}
        <div className="flex gap-2 items-end">
          <div className="flex-1 rounded-xl overflow-hidden border border-indigo-200 focus-within:border-indigo-400 focus-within:ring-2 focus-within:ring-indigo-100 transition-all bg-white">
            <textarea
              ref={inputRef}
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend() } }}
              placeholder={messages.length > 0 ? 'Refine or ask a follow-up…' : 'Describe the procedure logic…'}
              rows={2}
              disabled={isLoading}
              className="w-full bg-transparent text-xs text-slate-700 placeholder-slate-400 p-2.5 resize-none outline-none disabled:opacity-50"
            />
          </div>
          <button onClick={() => handleSend()} disabled={isLoading || !input.trim()}
            className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 transition-all disabled:opacity-30"
            style={{
              background: input.trim() && !isLoading ? 'linear-gradient(135deg,#4f46e5,#4338ca)' : '#e0e7ff',
              boxShadow: input.trim() && !isLoading ? '0 4px 12px rgba(67,56,202,0.35)' : 'none',
            }}>
            {isLoading
              ? <Loader2 className="h-4 w-4 text-indigo-400 animate-spin" />
              : <Send className={`h-3.5 w-3.5 ${input.trim() ? 'text-white' : 'text-indigo-400'}`} />}
          </button>
        </div>
        <p className="text-[9px] text-slate-400 text-center">⏎ Send · ⇧⏎ New line</p>
      </div>
    </div>
  )
}
