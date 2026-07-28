import React, { useState, useEffect, useRef } from 'react'
import { Database, RefreshCw, Trash2, BarChart2, CheckCircle, XCircle, Loader2, ChevronDown, ChevronRight, Power, Wifi, WifiOff, Globe, BookMarked, Layers } from 'lucide-react'
import client from '../../core/api/client'

// ── Utility ──────────────────────────────────────────────────────────────────

function StatusBadge({ status }) {
  if (status === 'idle')    return <span className="text-xs text-slate-400">Not run</span>
  if (status === 'running') return <span className="flex items-center gap-1 text-xs text-indigo-500"><Loader2 className="h-3 w-3 animate-spin" /> Running…</span>
  if (status === 'ok')      return <span className="flex items-center gap-1 text-xs text-green-600"><CheckCircle className="h-3 w-3" /> Done</span>
  if (status === 'error')   return <span className="flex items-center gap-1 text-xs text-red-500"><XCircle className="h-3 w-3" /> Error</span>
  return null
}

function ResultPanel({ result }) {
  const [open, setOpen] = useState(false)
  if (!result) return null
  const isErr = !!result.error
  return (
    <div className={`mt-2 rounded border text-xs font-mono ${isErr ? 'border-red-200 bg-red-50' : 'border-green-200 bg-green-50'}`}>
      <button
        onClick={() => setOpen(v => !v)}
        className="flex items-center gap-1 px-3 py-1.5 w-full text-left"
      >
        {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
        {isErr ? result.error : (result.message || 'Success')}
      </button>
      {open && (
        <pre className="px-3 pb-3 text-[11px] overflow-auto max-h-64 whitespace-pre-wrap">
          {JSON.stringify(result, null, 2)}
        </pre>
      )}
    </div>
  )
}

// ── Generic restart card ───────────────────────────────────────────────────────
// Props:
//   title, description, confirmMsg  — display text
//   restartUrl                      — POST endpoint to trigger restart
//   pollUrl                         — GET endpoint to poll until server is back
//   pollCheck(data) → bool          — return true when the poll response means "up"
//   borderColor, iconBg             — Tailwind classes for accent colour
//   footerNote                      — small grey note below the button

function RestartCard({
  title,
  description,
  confirmMsg,
  restartUrl,
  pollUrl,
  pollCheck = () => true,
  borderColor = 'border-indigo-100',
  iconBg      = 'bg-indigo-600',
  footerNote  = '',
  waitingLabel = 'Waiting for server to come back…',
  onlineLabel  = 'Server is online — reloading page…',
  timeoutMsg   = 'Server did not come back within 60 s. Check the console.',
}: any) {
  const [phase,   setPhase]   = useState('idle')   // idle | calling | waiting | online | error
  const [secs,    setSecs]    = useState(0)
  const [errMsg,  setErrMsg]  = useState('')
  const pollRef               = useRef<any>(null)

  useEffect(() => () => clearTimeout(pollRef.current), [])

  const poll = (tries = 0) => {
    if (tries > 60) {
      setPhase('error'); setErrMsg(timeoutMsg); return
    }
    setSecs(tries)
    pollRef.current = setTimeout(async () => {
      try {
        const r = await client.get(pollUrl)
        if (pollCheck(r.data)) {
          setPhase('online')
          setTimeout(() => window.location.reload(), 1200)
        } else {
          poll(tries + 1)
        }
      } catch {
        poll(tries + 1)
      }
    }, 1000)
  }

  const handleRestart = async () => {
    if (!window.confirm(confirmMsg)) return
    setPhase('calling'); setErrMsg('')
    try {
      await client.post(restartUrl)
    } catch { /* server may drop the connection — that is fine */ }
    setPhase('waiting')
    poll(0)
  }

  const busy = phase === 'calling' || phase === 'waiting' || phase === 'online'

  const statusColor =
    phase === 'idle'    ? 'text-slate-400'  :
    phase === 'calling' ? 'text-indigo-500' :
    phase === 'waiting' ? 'text-amber-500'  :
    phase === 'online'  ? 'text-green-600'  : 'text-red-500'

  const statusLabel =
    phase === 'idle'    ? 'Not started'  :
    phase === 'calling' ? 'Sending restart signal…' :
    phase === 'waiting' ? waitingLabel   :
    phase === 'online'  ? onlineLabel    : 'Restart failed'

  return (
    <div className={`card p-5 border-2 ${borderColor}`}>
      <div className="flex items-start gap-3 mb-4">
        <div className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${iconBg}`}>
          <Power className="h-5 w-5 text-white" />
        </div>
        <div className="min-w-0">
          <p className="font-semibold text-slate-800 text-sm">{title}</p>
          <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{description}</p>
        </div>
      </div>

      {/* Status bar */}
      <div className="mb-3 flex items-center gap-2 text-xs min-h-[1.5rem]">
        {(phase === 'calling' || phase === 'waiting') && (
          <Loader2 className={`h-3.5 w-3.5 animate-spin flex-shrink-0 ${statusColor}`} />
        )}
        {phase === 'online' && <Wifi    className={`h-3.5 w-3.5 flex-shrink-0 ${statusColor}`} />}
        {phase === 'error'  && <WifiOff className={`h-3.5 w-3.5 flex-shrink-0 ${statusColor}`} />}
        <span className={`font-medium ${statusColor}`}>{statusLabel}</span>
        {phase === 'waiting' && (
          <span className="text-slate-400 ml-1">({secs}s elapsed)</span>
        )}
      </div>

      {errMsg && (
        <div className="mb-3 text-xs text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">
          {errMsg}
        </div>
      )}

      <div className="flex items-center justify-between">
        <div className="text-[10px] text-slate-400">{footerNote}</div>
        <button
          onClick={handleRestart}
          disabled={busy}
          className={`flex items-center gap-1.5 text-xs px-4 py-1.5 rounded font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${iconBg} hover:opacity-90 text-white`}
        >
          {busy
            ? <Loader2    className="h-3.5 w-3.5 animate-spin" />
            : <RefreshCw  className="h-3.5 w-3.5" />}
          {busy ? 'Restarting…' : 'Restart'}
        </button>
      </div>
    </div>
  )
}

// ── Action card ───────────────────────────────────────────────────────────────

function ActionCard({ icon: Icon, iconBg, title, description, buttonLabel, buttonColor, onRun, dangerous }: any) {
  const [status, setStatus]   = useState('idle')
  const [result, setResult]   = useState<any>(null)

  async function run() {
    if (dangerous && !window.confirm(`⚠️ ${title}\n\nThis will WIPE existing data. Continue?`)) return
    setStatus('running')
    setResult(null)
    try {
      const res = await onRun()
      setStatus('ok')
      setResult(res)
    } catch (err) {
      setStatus('error')
      setResult({ error: err?.response?.data?.detail || err.message || 'Unknown error' })
    }
  }

  return (
    <div className="card p-5">
      <div className="flex items-start gap-3 mb-3">
        <div className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${iconBg}`}>
          <Icon className="h-5 w-5 text-white" />
        </div>
        <div className="min-w-0">
          <p className="font-semibold text-slate-800 text-sm">{title}</p>
          <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{description}</p>
        </div>
      </div>

      <div className="flex items-center justify-between">
        <StatusBadge status={status} />
        <button
          onClick={run}
          disabled={status === 'running'}
          className={`text-xs px-3 py-1.5 rounded font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${buttonColor}`}
        >
          {status === 'running' ? 'Running…' : buttonLabel}
        </button>
      </div>

      <ResultPanel result={result} />
    </div>
  )
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function DevTools() {
  return (
    <div className="p-6 max-w-4xl">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-slate-900">Dev Tools / Data Seeder</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Run these in order: <strong>1 → 2 → 3</strong>. Each step builds on the previous one.
        </p>
      </div>

      {/* ── Step 1: Budget Forms ─────────────────────────────────────────── */}
      <div className="mb-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-400 mb-3">Step 1 — Budget Forms (one-time setup)</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
        <ActionCard
          icon={Database}
          iconBg="bg-indigo-500"
          title="Regenerate Budget Forms"
          description="Wipes and recreates all 8 Budget form configs + physical DB tables + generated code. Run this once after a fresh install."
          buttonLabel="Regenerate Budget"
          buttonColor="bg-indigo-600 hover:bg-indigo-700 text-white"
          dangerous
          onRun={async () => {
            const r = await client.post('/admin/seed/budget')
            return r.data
          }}
        />
      </div>

      {/* ── Step 2: Master Data ──────────────────────────────────────────── */}
      <div className="mb-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-400 mb-3">Step 2 — Master Data</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
        <ActionCard
          icon={Database}
          iconBg="bg-violet-500"
          title="Seed Master Data"
          description="Wipes and reseeds Financial Years, Departments, Offices, and Budget Heads with realistic sample values."
          buttonLabel="Seed Masters"
          buttonColor="bg-violet-600 hover:bg-violet-700 text-white"
          dangerous
          onRun={async () => {
            const r = await client.post('/admin/seed/masters')
            return r.data
          }}
        />
      </div>

      {/* ── Reference Data ──────────────────────────────────────────────── */}
      <div className="mb-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-400 mb-3">Reference Data</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
        <ActionCard
          icon={Globe}
          iconBg="bg-teal-500"
          title="Seed Geo Data (India)"
          description="Wipes and reseeds Country, State, and City master tables with India's 28 states + 8 UTs and major cities. Safe to re-run."
          buttonLabel="Seed Geo Data"
          buttonColor="bg-teal-600 hover:bg-teal-700 text-white"
          dangerous
          onRun={async () => {
            const r = await client.post('/admin/seed/geo')
            return r.data
          }}
        />

        <ActionCard
          icon={BookMarked}
          iconBg="bg-cyan-600"
          title="Seed LOS Field Library"
          description={
            <>
              Wipes all <code className="bg-slate-100 px-1 rounded text-[11px]">LOS_*</code> entries and reseeds the Field Library from the LOS schema dictionary.
              <br /><br />
              <strong>Categories:</strong> Customer, Address, Employment, Financial, Loan Application, Collateral, Property, Vehicle, Business, Credit Assessment, Loan Sanction, Disbursement.
              <br />
              <strong>Fields:</strong> ~130 pure data-type fields — no dropdowns.
            </>
          }
          buttonLabel="Seed LOS Fields"
          buttonColor="bg-cyan-700 hover:bg-cyan-800 text-white"
          dangerous
          onRun={async () => {
            const r = await client.post('/admin/seed/field-library-los')
            return r.data
          }}
        />
      </div>

      {/* ── Budget ──────────────────────────────────────────────────────── */}
      <div className="mb-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-400 mb-3">Budget</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
        <ActionCard
          icon={Layers}
          iconBg="bg-teal-500"
          title="Seed Budget Masters"
          description={
            <>
              Creates the <strong>Account Heads</strong> and <strong>Program Categories</strong> custom masters
              (<code className="bg-slate-100 px-1 rounded text-[11px]">master_account_heads</code> / <code className="bg-slate-100 px-1 rounded text-[11px]">master_program_categories</code>).
              <br /><br />
              Run this <strong>first</strong> — the budget tables reference these as foreign keys, and they appear in the Custom Masters block.
              <br />
              Safe to re-run — skipped if they already exist.
            </>
          }
          buttonLabel="Seed Masters"
          buttonColor="bg-teal-600 hover:bg-teal-700 text-white"
          onRun={async () => {
            const r = await client.post('/admin/seed/budget-masters')
            return r.data
          }}
        />

        <ActionCard
          icon={Database}
          iconBg="bg-orange-500"
          title="Create Budget DB Tables"
          description={
            <>
              Creates all <strong>9 budget transaction tables</strong> in DB Designer format (<code className="bg-slate-100 px-1 rounded text-[11px]">tb_</code> prefix).
              Auto-creates the Account Head / Program Category masters first if missing.
              <br /><br />
              <strong>Tables:</strong> Estimates, Allocations, Distributions, Re-appropriations, Surrenders, Supplementary Requests, Control Rules, Freeze Periods, Balance Snapshots.
              <br />
              Safe to re-run — existing tables are skipped automatically.
            </>
          }
          buttonLabel="Create Tables"
          buttonColor="bg-orange-600 hover:bg-orange-700 text-white"
          onRun={async () => {
            const r = await client.post('/admin/seed/budget-db-tables')
            return r.data
          }}
        />

        <ActionCard
          icon={Layers}
          iconBg="bg-amber-500"
          title="Seed Budget Field Library"
          description={
            <>
              Wipes all <code className="bg-slate-100 px-1 rounded text-[11px]">BGT_*</code> entries and reseeds the Field Library from the Budget module schema.
              Also creates the Account Heads / Program Categories custom masters if missing.
              <br /><br />
              <strong>Categories:</strong> Budget, Budget Estimate, Budget Allocation, Budget Distribution, Budget Re-appropriation, Budget Surrender, Budget Supplementary, Budget Control Rule, Budget Freeze.
              <br />
              <strong>Fields:</strong> ~55 fields including master lookups for Account Heads and Program Categories.
            </>
          }
          buttonLabel="Seed Budget Fields"
          buttonColor="bg-amber-600 hover:bg-amber-700 text-white"
          dangerous
          onRun={async () => {
            const r = await client.post('/admin/seed/budget-field-library')
            return r.data
          }}
        />
      </div>

      {/* ── Sanction ────────────────────────────────────────────────────── */}
      <div className="mb-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-400 mb-3">Sanction</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
        <ActionCard
          icon={Database}
          iconBg="bg-orange-500"
          title="Create Sanction DB Tables"
          description={
            <>
              Creates all <strong>7 sanction tables</strong> in DB Designer format (<code className="bg-slate-100 px-1 rounded text-[11px]">tb_</code> prefix).
              <br /><br />
              <strong>Tables:</strong> Workflow, Request, Order, Approval Note, Revision, Cancellation, Release Schedule.
              <br />
              Master lookups (Department, Office, Account Head) are wired as foreign keys.
              Safe to re-run — existing tables are skipped automatically.
            </>
          }
          buttonLabel="Create Tables"
          buttonColor="bg-orange-600 hover:bg-orange-700 text-white"
          onRun={async () => {
            const r = await client.post('/admin/seed/sanction-db-tables')
            return r.data
          }}
        />

        <ActionCard
          icon={Layers}
          iconBg="bg-amber-500"
          title="Seed Sanction Field Library"
          description={
            <>
              Wipes all <code className="bg-slate-100 px-1 rounded text-[11px]">SNC_*</code> entries and reseeds the Field Library from the Sanction module schema.
              <br /><br />
              <strong>Categories:</strong> Sanction Workflow, Request, Order, Approval Note, Revision, Cancellation, Release Schedule.
              <br />
              <strong>Fields:</strong> ~55 fields including master lookups (Department, Office, Account Head) and status dropdowns.
            </>
          }
          buttonLabel="Seed Sanction Fields"
          buttonColor="bg-amber-600 hover:bg-amber-700 text-white"
          dangerous
          onRun={async () => {
            const r = await client.post('/admin/seed/sanction-field-library')
            return r.data
          }}
        />
      </div>

      {/* ── Procurement ─────────────────────────────────────────────────── */}
      <div className="mb-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-400 mb-3">Procurement</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
        <ActionCard
          icon={Database}
          iconBg="bg-orange-500"
          title="Create Procurement DB Tables"
          description={
            <>
              Creates all <strong>25 procurement tables</strong> in DB Designer format (<code className="bg-slate-100 px-1 rounded text-[11px]">tb_</code> prefix).
              <br /><br />
              <strong>Tables:</strong> Procurement Plan, Purchase Requisition (+lines), Tender (+map/lines),
              Bid (+lines), Technical/Financial Evaluation, Comparative Statement, Award, Contract,
              Purchase Order (+lines), GRN (+lines), Inspection (+lines), Vendor Invoice (+lines),
              Invoice Match, Vendor Performance.
              <br />
              <strong>No foreign keys</strong> — add references manually later. Standard columns only
              (no source BIGSERIAL PKs / audit cols). Safe to re-run — existing tables are skipped.
            </>
          }
          buttonLabel="Create Tables"
          buttonColor="bg-orange-600 hover:bg-orange-700 text-white"
          onRun={async () => {
            const r = await client.post('/admin/seed/procurement-db-tables')
            return r.data
          }}
        />

        <ActionCard
          icon={Layers}
          iconBg="bg-amber-500"
          title="Seed Procurement Field Library"
          description={
            <>
              Wipes all <code className="bg-slate-100 px-1 rounded text-[11px]">PROC_*</code> entries and reseeds the Field Library from the Procurement schema.
              <br /><br />
              <strong>Categories:</strong> one per procurement table (Plan, Requisition, Tender, Bid,
              Evaluation, Comparative Statement, Award, Contract, PO, GRN, Inspection, Invoice, Performance).
              <br />
              Every business column becomes a reusable <code className="bg-slate-100 px-1 rounded text-[11px]">PROC_*</code> field blueprint.
            </>
          }
          buttonLabel="Seed Procurement Fields"
          buttonColor="bg-amber-600 hover:bg-amber-700 text-white"
          dangerous
          onRun={async () => {
            const r = await client.post('/admin/seed/procurement-field-library')
            return r.data
          }}
        />

        <ActionCard
          icon={Database}
          iconBg="bg-purple-500"
          title="Seed Item Master"
          description={
            <>
              Creates <strong>Item Master</strong> (plus <strong>Item Category</strong> and <strong>Unit of Measure</strong>)
              as <strong>custom masters</strong> under Master Data — following the custom-master norm
              (<code className="bg-slate-100 px-1 rounded text-[11px]">code</code> / <code className="bg-slate-100 px-1 rounded text-[11px]">name</code> / <code className="bg-slate-100 px-1 rounded text-[11px]">description</code> / <code className="bg-slate-100 px-1 rounded text-[11px]">is_active</code>).
              <br /><br />
              <strong>Extra fields:</strong> Category (→ Item Category), Unit of Measure (→ UoM),
              Item Type, HSN/SAC Code, Technical Specification, Brand, Model No, Inspection Required, Inventory Item.
              <br />
              Category / UoM are created first so the FK links resolve. Safe to re-run — existing masters are skipped.
            </>
          }
          buttonLabel="Seed Item Master"
          buttonColor="bg-purple-600 hover:bg-purple-700 text-white"
          onRun={async () => {
            const r = await client.post('/admin/seed/item-master')
            return r.data
          }}
        />
      </div>

      {/* ── Step 3: Sample Records + Reports ────────────────────────────── */}
      <div className="mb-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-400 mb-3">Step 3 — Sample Records &amp; Reports</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
        <ActionCard
          icon={BarChart2}
          iconBg="bg-emerald-500"
          title="Seed Sample Budget Records"
          description={
            <>
              Inserts realistic demo records across all 8 budget forms with various workflow statuses
              (DRAFT / SUBMITTED / VERIFIED / APPROVED) plus 5 ready-to-run reports in Report Builder.
              <br /><br />
              <strong>Records inserted:</strong> ~5 Estimates, 8 Allocations, 4 Distributions,
              2 Reappropriations, 2 Supplementaries, 2 Surrenders, 1 Freeze, 2 Control Rules.
              <br />
              <strong>Reports created:</strong> Department Allocation Summary, Budget Head Analysis,
              Flow Status Tracker, Estimate vs Allocation, Supplementary &amp; Surrender Tracker.
            </>
          }
          buttonLabel="Seed Sample Data"
          buttonColor="bg-emerald-600 hover:bg-emerald-700 text-white"
          dangerous
          onRun={async () => {
            const r = await client.post('/admin/seed/sample-data')
            return r.data
          }}
        />
      </div>

      {/* ── Server restart ───────────────────────────────────────────────── */}
      <div className="mb-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-400 mb-3">Server Controls</p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">

        {/* Backend */}
        <RestartCard
          title="Restart Backend (uvicorn)"
          description={
            <>
              In-place process restart via <code className="bg-slate-100 px-1 rounded">os.execv</code>.
              Same port, args &amp; env are preserved. Page auto-reloads once the API is healthy again.
            </>
          }
          confirmMsg="This will restart the uvicorn backend (~3–5 s downtime). Proceed?"
          restartUrl="/admin/restart"
          pollUrl="/health"
          pollCheck={() => true}
          borderColor="border-indigo-100"
          iconBg="bg-indigo-600"
          waitingLabel="Waiting for API to come back…"
          onlineLabel="API is online — reloading page…"
          timeoutMsg="Backend did not come back within 60 s. Check uvicorn console."
          footerNote="Picks up new routes, models, and routers"
        />

        {/* Frontend */}
        <RestartCard
          title="Restart Frontend (Vite)"
          description="Kills the Vite dev-server process on port 5174 and runs npm run dev again. Use this when you add a new page or route that Vite's HMR hasn't picked up."
          confirmMsg="This will kill and restart the Vite dev server (~5–10 s downtime). Proceed?"
          restartUrl="/admin/restart/frontend"
          pollUrl="/admin/frontend-status"
          pollCheck={data => data?.up === true}
          borderColor="border-violet-100"
          iconBg="bg-violet-600"
          waitingLabel="Waiting for Vite to come back…"
          onlineLabel="Vite is online — reloading page…"
          timeoutMsg="Vite did not come back within 60 s. Check the npm console."
          footerNote="Picks up new pages, routes, and assets"
        />
      </div>

      {/* ── Danger zone ──────────────────────────────────────────────────── */}
      <div className="mb-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-red-400 mb-3">⚠ Danger Zone</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <ActionCard
          icon={Trash2}
          iconBg="bg-red-500"
          title="Clear All Form Data"
          description="Deletes every record from all form_* tables and clears workflow history. Does NOT drop tables or touch master data."
          buttonLabel="Clear Form Data"
          buttonColor="bg-red-600 hover:bg-red-700 text-white"
          dangerous
          onRun={async () => {
            const r = await client.post('/admin/seed/clear-form-data')
            return r.data
          }}
        />

        <ActionCard
          icon={RefreshCw}
          iconBg="bg-orange-500"
          title="Full Platform Reset"
          description={
            <>
              Nuclear reset — wipes generated forms, custom pages, non-core roles, and non-superuser users. Re-seeds the 12-module catalog.
              <br /><br />
              <strong>Wiped:</strong> All generated forms + DB tables, custom pages, role permissions, non-core roles, non-superuser users, generated files.<br />
              <strong>Kept:</strong> Superuser accounts, core roles (ADMIN/MAKER/CHECKER/APPROVER/AUDITOR), entity &amp; master data, workflows.
            </>
          }
          buttonLabel="Full Reset"
          buttonColor="bg-orange-600 hover:bg-orange-700 text-white"
          dangerous
          onRun={async () => {
            const r = await client.post('/admin/seed/reset')
            return r.data
          }}
        />
      </div>
    </div>
  )
}
