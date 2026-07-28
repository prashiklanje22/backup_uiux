import React, { useState, useEffect, useRef, useCallback } from 'react'
import client from '../../core/api/client'
import {
  GitBranch, GitPullRequest, RefreshCw, Terminal,
  CheckCircle, XCircle, Loader2, Package, Clock,
  Rocket, RotateCcw, Copy, Trash2, ChevronRight,
  AlertTriangle, Wifi, WifiOff, Zap, Monitor, Server,
} from 'lucide-react'

// ─── log line colorizer ───────────────────────────────────────────────────────
function colorLine(line) {
  if (/^\$\s/.test(line))                              return 'text-cyan-400 font-semibold'
  if (/\[COMPLETED SUCCESSFULLY\]/.test(line))         return 'text-emerald-400 font-bold'
  if (/\[FAILED\]|\[ERROR\]/.test(line))               return 'text-red-400 font-bold'
  if (/^error:|error\s/i.test(line))                   return 'text-red-400'
  if (/^warning:|warning\s/i.test(line))               return 'text-amber-400'
  if (/^Step \d|Successfully built|Successfully tagged/i.test(line)) return 'text-emerald-300'
  if (/pulling|pushed|digest:|status:/i.test(line))    return 'text-sky-300'
  return 'text-zinc-300'
}

// ─── status badge ─────────────────────────────────────────────────────────────
function StatusBadge({ status }) {
  const map = {
    pending: { color: 'text-amber-400 bg-amber-950 border-amber-800', icon: Clock,    label: 'Pending' },
    running: { color: 'text-sky-400  bg-sky-950  border-sky-800',   icon: Loader2,  label: 'Running', spin: true },
    done:    { color: 'text-emerald-400 bg-emerald-950 border-emerald-800', icon: CheckCircle, label: 'Done' },
    error:   { color: 'text-red-400 bg-red-950 border-red-800',     icon: XCircle,  label: 'Failed' },
  }
  const cfg = map[status] || map.pending
  const Icon = cfg.icon
  return (
    <span className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2 py-1 rounded-full border ${cfg.color}`}>
      <Icon className={`h-3 w-3 ${cfg.spin ? 'animate-spin' : ''}`} />
      {cfg.label}
    </span>
  )
}

// ─── main page ────────────────────────────────────────────────────────────────
export default function DeployPage() {
  const [info, setInfo]           = useState<any>(null)
  const [infoLoading, setInfoLoading] = useState(true)
  const [jobStatus, setJobStatus] = useState<any>(null)   // null | pending | running | done | error
  const [activeJob, setActiveJob] = useState<any>(null)
  const [logs, setLogs]           = useState<any[]>([])     // array of strings
  const [cursor, setCursor]       = useState(0)
  const termRef = useRef<any>(null)
  const pollRef = useRef<any>(null)
  const cursorRef = useRef(0)

  // keep cursorRef in sync
  useEffect(() => { cursorRef.current = cursor }, [cursor])

  const fetchInfo = useCallback(async () => {
    setInfoLoading(true)
    try {
      const r = await client.get('/admin/deploy/info')
      setInfo(r.data)
    } catch (e) {
      setInfo(null)
    } finally {
      setInfoLoading(false)
    }
  }, [])

  useEffect(() => { fetchInfo() }, [fetchInfo])

  const stopPolling = () => {
    if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null }
  }

  const startPolling = (jobId) => {
    stopPolling()
    pollRef.current = setInterval(async () => {
      try {
        const r = await client.get(`/admin/deploy/job/${jobId}?cursor=${cursorRef.current}`)
        const { status, new_lines, cursor: newCursor } = r.data
        if (new_lines.length > 0) {
          setLogs(prev => [...prev, ...new_lines])
          setCursor(newCursor)
          cursorRef.current = newCursor
          if (termRef.current) termRef.current.scrollTop = termRef.current.scrollHeight
        }
        setJobStatus(status)
        if (status === 'done' || status === 'error') {
          stopPolling()
          setActiveJob(null)
          fetchInfo()
        }
      } catch { stopPolling() }
    }, 400)
  }

  useEffect(() => () => stopPolling(), [])

  const runAction = async (action) => {
    stopPolling()
    setLogs([])
    setCursor(0)
    cursorRef.current = 0
    setJobStatus('pending')
    setActiveJob(null)
    try {
      const r = await client.post('/admin/deploy/start', { action })
      setActiveJob(r.data.job_id)
      startPolling(r.data.job_id)
    } catch (e) {
      setJobStatus('error')
      setLogs([`[ERROR] ${e.response?.data?.detail || e.message}\n`])
    }
  }

  const isRunning = jobStatus === 'running' || jobStatus === 'pending'
  const logText   = logs.join('')

  const copyLogs = () => navigator.clipboard.writeText(logText)

  return (
    <div className="flex flex-col h-full bg-slate-50">

      {/* ── Header ─────────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-white flex-shrink-0">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-xl bg-indigo-600 flex items-center justify-center shadow-sm">
            <Rocket className="h-5 w-5 text-white" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-slate-900">Deploy Control</h1>
            <p className="text-xs text-slate-400">Pull from Git · Rebuild Docker</p>
          </div>
        </div>
        <button
          onClick={fetchInfo}
          disabled={infoLoading}
          className="flex items-center gap-1.5 text-xs text-slate-500 hover:text-indigo-600 px-3 py-1.5 border border-slate-200 rounded-lg hover:border-indigo-200 hover:bg-indigo-50 transition-colors"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${infoLoading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      <div className="flex-1 overflow-auto p-6 space-y-5">

        {/* ── Agent status banner ─────────────────────────────────────── */}
        {info && (
          <div className={`flex items-center gap-2.5 px-4 py-2.5 rounded-xl border text-sm font-medium ${
            info.agent_available
              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
              : 'bg-amber-50 border-amber-200 text-amber-700'
          }`}>
            <span className={`h-2 w-2 rounded-full shrink-0 ${info.agent_available ? 'bg-emerald-400' : 'bg-amber-400'}`} />
            {info.agent_available
              ? 'Deploy Agent is running on the host — Deploy button will work on the server.'
              : 'Deploy Agent not detected — running in direct mode (dev only). Set up deploy_agent.py on the server for production deploys.'
            }
          </div>
        )}

        {/* ── Info cards ──────────────────────────────────────────────── */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">

          {/* Git info */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 col-span-2">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-400 uppercase tracking-widest">
              <GitBranch className="h-3.5 w-3.5" /> Git Repository
            </div>
            {infoLoading ? (
              <div className="flex items-center gap-2 text-slate-400 text-sm">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading…
              </div>
            ) : info ? (
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-400 w-24 shrink-0">Branch</span>
                  <span className="inline-flex items-center gap-1 text-sm font-semibold text-indigo-700 bg-indigo-50 border border-indigo-100 px-2 py-0.5 rounded-md">
                    <GitBranch className="h-3 w-3" />{info.git_branch}
                  </span>
                </div>
                <div className="flex items-start gap-2">
                  <span className="text-xs text-slate-400 w-24 shrink-0 pt-0.5">Last commit</span>
                  <code className="text-xs text-slate-700 font-mono bg-slate-50 px-2 py-0.5 rounded border border-slate-100 leading-relaxed">{info.git_last_commit}</code>
                </div>
                {(info.commits_ahead > 0 || info.commits_behind > 0) && (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-400 w-24 shrink-0">Remote</span>
                    <div className="flex items-center gap-2">
                      {info.commits_ahead > 0 && (
                        <span className="text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                          ↑ {info.commits_ahead} ahead
                        </span>
                      )}
                      {info.commits_behind > 0 && (
                        <span className="text-[11px] font-semibold text-sky-700 bg-sky-50 border border-sky-200 px-2 py-0.5 rounded-full">
                          ↓ {info.commits_behind} behind
                        </span>
                      )}
                    </div>
                  </div>
                )}
                {info.git_status && (
                  <div className="flex items-start gap-2">
                    <span className="text-xs text-slate-400 w-24 shrink-0 pt-0.5">Uncommitted</span>
                    <span className="text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full flex items-center gap-1">
                      <AlertTriangle className="h-3 w-3" /> {info.git_status.split('\n').length} file(s)
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-red-400">Could not load git info</p>
            )}
          </div>

          {/* Docker containers */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-400 uppercase tracking-widest">
              <Package className="h-3.5 w-3.5" /> Docker Containers
            </div>
            {infoLoading ? (
              <div className="flex items-center gap-2 text-slate-400 text-sm">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading…
              </div>
            ) : info?.docker_containers?.length > 0 ? (
              <div className="space-y-2">
                {info.docker_containers.map(c => {
                  const up = /^Up /i.test(c.status)
                  return (
                    <div key={c.name} className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-700 truncate">{c.name}</p>
                        <p className="text-[10px] text-slate-400 truncate">{c.image}</p>
                      </div>
                      <span className={`shrink-0 flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                        up ? 'text-emerald-700 bg-emerald-50 border-emerald-200' : 'text-slate-500 bg-slate-100 border-slate-200'
                      }`}>
                        {up ? <Wifi className="h-2.5 w-2.5" /> : <WifiOff className="h-2.5 w-2.5" />}
                        {up ? 'Up' : 'Down'}
                      </span>
                    </div>
                  )
                })}
              </div>
            ) : (
              <p className="text-xs text-slate-400">No running containers found</p>
            )}
          </div>
        </div>

        {/* ── Action buttons ───────────────────────────────────────────── */}
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-3">Actions</p>
          <div className="flex flex-wrap gap-3">
            <button
              onClick={() => runAction('docker_restart')}
              disabled={isRunning}
              className="flex items-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-xl shadow-sm transition-colors"
              title="Fast restart — restarts backend, picks up bind-mounted generated Python files"
            >
              {isRunning
                ? <Loader2 className="h-4 w-4 animate-spin" />
                : <Zap className="h-4 w-4" />}
              Restart Services
            </button>
            <button
              onClick={() => runAction('rebuild_frontend')}
              disabled={isRunning}
              className="flex items-center gap-2 px-4 py-2.5 bg-violet-600 hover:bg-violet-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-xl shadow-sm transition-colors"
              title="Rebuild only the frontend container — use after generating new pages so they appear in the sidebar"
            >
              {isRunning
                ? <Loader2 className="h-4 w-4 animate-spin" />
                : <Monitor className="h-4 w-4" />}
              Rebuild Frontend
            </button>
            <button
              onClick={() => runAction('rebuild_backend')}
              disabled={isRunning}
              className="flex items-center gap-2 px-4 py-2.5 bg-teal-600 hover:bg-teal-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-xl shadow-sm transition-colors"
              title="Rebuild only the backend container — use after adding Python packages or changing backend code"
            >
              {isRunning
                ? <Loader2 className="h-4 w-4 animate-spin" />
                : <Server className="h-4 w-4" />}
              Rebuild Backend
            </button>
            <button
              onClick={() => runAction('git_pull')}
              disabled={isRunning}
              className="flex items-center gap-2 px-4 py-2.5 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-xl shadow-sm transition-colors"
            >
              <GitPullRequest className="h-4 w-4" />
              Git Pull
            </button>
            <button
              onClick={() => runAction('docker_rebuild')}
              disabled={isRunning}
              className="flex items-center gap-2 px-4 py-2.5 bg-orange-500 hover:bg-orange-600 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-xl shadow-sm transition-colors"
            >
              <RotateCcw className="h-4 w-4" />
              Rebuild Docker
            </button>
            <button
              onClick={() => runAction('pull_and_rebuild')}
              disabled={isRunning}
              className="flex items-center gap-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-xl shadow-sm transition-colors"
            >
              {isRunning
                ? <Loader2 className="h-4 w-4 animate-spin" />
                : <Rocket className="h-4 w-4" />}
              Pull + Rebuild
            </button>
          </div>
          <p className="mt-3 text-[11px] text-slate-400">
            <span className="font-semibold text-emerald-600">Restart Services</span> — fast restart, picks up new Python routers (5–10s).&nbsp;
            <span className="font-semibold text-violet-600">Rebuild Frontend</span> — UI bundle only, use after generating new pages (~2 min).&nbsp;
            <span className="font-semibold text-teal-600">Rebuild Backend</span> — backend only, use after adding Python packages (~2 min).&nbsp;
            <span className="font-semibold text-orange-500">Rebuild Docker</span> — rebuilds all containers.&nbsp;
            <span className="font-semibold text-indigo-600">Pull + Rebuild</span> — git pull then full rebuild.
          </p>
          {isRunning && (
            <p className="mt-3 text-xs text-amber-600 flex items-center gap-1.5">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Job running — other actions are disabled until complete.
            </p>
          )}
        </div>

        {/* ── Terminal output ──────────────────────────────────────────── */}
        <div className="rounded-xl border border-zinc-800 overflow-hidden shadow-xl">
          {/* Terminal header */}
          <div className="flex items-center justify-between px-4 py-2.5 bg-zinc-900 border-b border-zinc-800">
            <div className="flex items-center gap-2">
              <div className="flex gap-1.5">
                <span className="h-3 w-3 rounded-full bg-red-500" />
                <span className="h-3 w-3 rounded-full bg-amber-400" />
                <span className="h-3 w-3 rounded-full bg-emerald-500" />
              </div>
              <div className="flex items-center gap-2 ml-2">
                <Terminal className="h-3.5 w-3.5 text-zinc-400" />
                <span className="text-xs text-zinc-400 font-mono">deploy log</span>
                {jobStatus && <StatusBadge status={jobStatus} />}
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={copyLogs}
                disabled={logs.length === 0}
                className="p-1.5 text-zinc-500 hover:text-zinc-200 hover:bg-zinc-800 rounded transition-colors disabled:opacity-30"
                title="Copy logs"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={() => { setLogs([]); setCursor(0); cursorRef.current = 0; setJobStatus(null) }}
                disabled={isRunning}
                className="p-1.5 text-zinc-500 hover:text-zinc-200 hover:bg-zinc-800 rounded transition-colors disabled:opacity-30"
                title="Clear"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Log area */}
          <div
            ref={termRef}
            className="bg-zinc-950 h-80 overflow-y-auto p-4 font-mono text-xs leading-5 scroll-smooth"
          >
            {logs.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full gap-2 text-zinc-600">
                <Terminal className="h-8 w-8" />
                <p>Run an action to see output here.</p>
              </div>
            ) : (
              logs.map((line, i) => (
                <span key={i} className={`block whitespace-pre-wrap break-all ${colorLine(line)}`}>
                  {line}
                </span>
              ))
            )}
            {isRunning && (
              <span className="inline-flex items-center gap-1 text-zinc-500 mt-1">
                <span className="animate-pulse">▌</span>
              </span>
            )}
          </div>
        </div>

      </div>
    </div>
  )
}
