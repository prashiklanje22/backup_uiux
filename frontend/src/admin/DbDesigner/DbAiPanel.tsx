import React, { useState, useRef, useEffect } from 'react'
import { Loader2, X, Send, Sparkles, AlertCircle, Copy, Check, Database, Eye, Wand2, ChevronRight, Table2, Zap } from 'lucide-react'
import { dbDesignerApi } from '../../core/api/dbDesignerApi'

const TABLE_HINTS = [
  { icon: Database, text: 'Suggest fields for a vendor master table', label: 'Table design',  color: 'emerald' },
  { icon: Table2,   text: 'What columns should tb_employee have?',    label: 'Column list',  color: 'teal'    },
  { icon: Wand2,    text: 'Design a procurement table structure',      label: 'Procurement',  color: 'green'   },
]

const VIEW_HINTS = [
  { icon: Eye,      text: 'Write a view joining tb_vendor and tb_purchase',  label: 'Join view',   color: 'emerald' },
  { icon: Database, text: 'Create a summary view with aggregated amounts',   label: 'Summary',     color: 'teal'    },
  { icon: Wand2,    text: 'Refactor this view for better performance',       label: 'Refactor',    color: 'green'   },
]

const TRIGGER_HINTS = [
  { icon: Zap,      text: 'Write an AFTER INSERT trigger to log audit rows',   label: 'Audit log',    color: 'emerald' },
  { icon: Wand2,    text: 'Trigger to auto-set updated_at before UPDATE',       label: 'Timestamp',    color: 'teal'    },
  { icon: Database, text: 'Trigger to cascade a soft-delete flag to children',  label: 'Cascade',      color: 'green'   },
]

const COLORS = {
  emerald: { bg: '#ecfdf5', border: '#a7f3d0', icon: '#10b981' },
  teal:    { bg: '#f0fdfa', border: '#99f6e4', icon: '#0d9488' },
  green:   { bg: '#f0fdf4', border: '#bbf7d0', icon: '#16a34a' },
}

function TypingDots() {
  return (
    <div className="flex items-center gap-1 px-1 py-0.5">
      {[0, 1, 2].map(i => (
        <span key={i} className="w-2 h-2 rounded-full bg-emerald-400"
          style={{ animation: `aiBounce 1.2s ease-in-out ${i * 0.2}s infinite` }} />
      ))}
      <style>{`@keyframes aiBounce{0%,80%,100%{transform:translateY(0);opacity:.5}40%{transform:translateY(-5px);opacity:1}}`}</style>
    </div>
  )
}

function AiAvatar() {
  return (
    <div className="w-6 h-6 rounded-lg flex items-center justify-center flex-shrink-0"
      style={{ background: 'linear-gradient(135deg,#10b981,#0d9488)', boxShadow: '0 2px 8px rgba(16,185,129,0.35)' }}>
      <Sparkles className="h-3.5 w-3.5 text-white" />
    </div>
  )
}

function CopyButton({ text }) {
  const [copied, setCopied] = useState(false)
  const copy = () => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    })
  }
  return (
    <button onClick={copy}
      className="flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold transition-colors"
      style={{ color: copied ? '#10b981' : '#64748b' }}
      title="Copy">
      {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
      {copied ? 'Copied' : 'Copy'}
    </button>
  )
}

export default function DbAiPanel({ context = 'tables', currentContent, onClose }: any) {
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
    content: m.role === 'user' ? m.text : m.answer,
  }))

  const handleSend = async (overrideText?: any) => {
    const q = (overrideText ?? input).trim()
    if (!q || isLoading) return
    setMessages(prev => [...prev, { role: 'user', text: q }])
    setInput('')
    setIsLoading(true)
    try {
      const res = await dbDesignerApi.ask({
        question: q,
        context,
        current_content: currentContent || null,
        conversation_history: getHistory(),
      })
      setMessages(prev => [...prev, { role: 'assistant', answer: res.answer }])
    } catch (e) {
      setMessages(prev => [...prev, {
        role: 'assistant',
        answer: e.response?.data?.detail || 'AI assistant failed. Please try again.',
        isError: true,
      }])
    } finally {
      setIsLoading(false)
      inputRef.current?.focus()
    }
  }

  const hints    = context === 'views'    ? VIEW_HINTS
                : context === 'triggers' ? TRIGGER_HINTS
                :                          TABLE_HINTS
  const subtitle = context === 'views'    ? 'View SQL generator'
                : context === 'triggers' ? 'Trigger + PL/pgSQL assistant'
                :                          'Table design assistant'

  return (
    <div className="w-80 flex-shrink-0 flex flex-col overflow-hidden h-full bg-white"
      style={{ borderLeft: '1px solid #a7f3d0' }}>

      {/* ── Header ── */}
      <div className="px-4 py-3 flex items-center justify-between flex-shrink-0"
        style={{ background: 'linear-gradient(135deg,#059669 0%,#0d9488 100%)', boxShadow: '0 2px 12px rgba(5,150,105,0.25)' }}>
        <div className="flex items-center gap-2.5">
          <div className="relative">
            <div className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center">
              <Sparkles className="h-4 w-4 text-white" />
            </div>
            <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-lime-400 border-2 border-emerald-700" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-bold text-white">Ask AI</span>
              <span className="text-[9px] bg-white/20 text-white px-1.5 py-0.5 rounded-full font-bold tracking-wider">BETA</span>
            </div>
            <p className="text-[10px] text-emerald-100">{subtitle}</p>
          </div>
        </div>
        <button onClick={onClose}
          className="w-7 h-7 rounded-lg flex items-center justify-center text-white/70 hover:text-white hover:bg-white/15 transition-all">
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* ── Chat area ── */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-4 min-h-0 bg-slate-50"
        style={{ scrollbarWidth: 'thin', scrollbarColor: '#a7f3d0 transparent' }}>

        {/* Empty state */}
        {messages.length === 0 && !isLoading && (
          <div className="py-1 space-y-4">
            <div className="rounded-2xl p-4 text-center"
              style={{ background: 'linear-gradient(135deg,#ecfdf5 0%,#d1fae5 100%)', border: '1px solid #a7f3d0' }}>
              <div className="w-12 h-12 rounded-2xl mx-auto mb-3 flex items-center justify-center"
                style={{ background: 'linear-gradient(135deg,#059669,#0d9488)', boxShadow: '0 6px 20px rgba(5,150,105,0.3)' }}>
                <Sparkles className="h-6 w-6 text-white" />
              </div>
              <p className="text-sm font-bold text-emerald-900 mb-1">DB Design Assistant</p>
              <p className="text-[11px] text-emerald-700 leading-relaxed">
                Ask me to suggest fields, design table structures,<br />or write view SQL.
              </p>
            </div>

            {/* Refactor chip */}
            {currentContent && (
              <button onClick={() => handleSend('Review and suggest improvements for my current design')}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl border bg-white text-left transition-all hover:border-emerald-300 hover:shadow-sm group"
                style={{ borderColor: '#a7f3d0', boxShadow: '0 1px 4px rgba(0,0,0,0.05)' }}>
                <div className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 bg-emerald-50">
                  <Wand2 className="h-3.5 w-3.5 text-emerald-600" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[11px] font-semibold text-emerald-800">Review current design</p>
                  <p className="text-[10px] text-slate-400 truncate">Get improvement suggestions</p>
                </div>
                <ChevronRight className="h-3.5 w-3.5 text-emerald-400 flex-shrink-0 group-hover:translate-x-0.5 transition-transform" />
              </button>
            )}

            {/* Hint cards */}
            <div>
              <p className="text-[9px] text-slate-400 uppercase tracking-widest font-bold mb-2 px-0.5">Try an example</p>
              <div className="space-y-1.5">
                {hints.map(({ icon: Icon, text, label, color }) => {
                  const c = COLORS[color]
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
                  style={{ background: 'linear-gradient(135deg,#059669,#0d9488)', boxShadow: '0 3px 12px rgba(5,150,105,0.25)' }}>
                  {msg.text}
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <AiAvatar />
                  <span className="text-[10px] font-bold text-emerald-600 uppercase tracking-wide">AI</span>
                </div>
                <div className={`ml-2 rounded-xl rounded-tl-sm overflow-hidden border shadow-sm ${
                  msg.isError ? 'border-red-200 bg-red-50' : 'border-slate-200 bg-white'
                }`}>
                  {msg.isError && (
                    <div className="flex items-center gap-1.5 px-3 py-2 border-b border-red-100">
                      <AlertCircle className="h-3.5 w-3.5 text-red-500 flex-shrink-0" />
                      <span className="text-[11px] text-red-600 font-medium">AI error</span>
                    </div>
                  )}
                  <div className="px-3 py-2.5 text-xs leading-relaxed text-slate-700 whitespace-pre-wrap">
                    {msg.answer}
                  </div>
                  {!msg.isError && (
                    <div className="flex items-center justify-end px-2 pb-1.5 border-t border-slate-100">
                      <CopyButton text={msg.answer} />
                    </div>
                  )}
                </div>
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

      {/* ── Input area ── */}
      <div className="flex-shrink-0 p-3 bg-white space-y-2"
        style={{ borderTop: '1px solid #a7f3d0' }}>
        {messages.length > 0 && !isLoading && (
          <p className="text-[10px] text-slate-400 text-center">AI remembers this conversation</p>
        )}
        <div className="flex gap-2 items-end">
          <div className="flex-1 rounded-xl overflow-hidden border border-emerald-200 focus-within:border-emerald-400 focus-within:ring-2 focus-within:ring-emerald-100 transition-all bg-white">
            <textarea
              ref={inputRef}
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend() } }}
              placeholder={messages.length > 0 ? 'Ask a follow-up…' : 'Describe what you need…'}
              rows={2}
              disabled={isLoading}
              className="w-full bg-transparent text-xs text-slate-700 placeholder-slate-400 p-2.5 resize-none outline-none disabled:opacity-50"
            />
          </div>
          <button onClick={() => handleSend()} disabled={isLoading || !input.trim()}
            className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 transition-all disabled:opacity-30"
            style={{
              background: input.trim() && !isLoading ? 'linear-gradient(135deg,#059669,#0d9488)' : '#d1fae5',
              boxShadow: input.trim() && !isLoading ? '0 4px 12px rgba(5,150,105,0.35)' : 'none',
            }}>
            {isLoading
              ? <Loader2 className="h-4 w-4 text-emerald-400 animate-spin" />
              : <Send className={`h-3.5 w-3.5 ${input.trim() ? 'text-white' : 'text-emerald-400'}`} />}
          </button>
        </div>
        <p className="text-[9px] text-slate-400 text-center">⏎ Send · ⇧⏎ New line</p>
      </div>
    </div>
  )
}
