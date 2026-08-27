import React, { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell,
} from 'recharts'
import {
  TrendingUp, FileText, CheckCircle2, Clock, AlertCircle, IndianRupee, RefreshCw,
} from 'lucide-react'
import client from '../core/api/client'

// ── helpers ──────────────────────────────────────────────────────────────────
const fmt = (n) =>
  new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(n || 0)

const STATUS_COLOR = {
  DRAFT:      '#94a3b8',
  SUBMITTED:  '#3b82f6',
  VERIFIED:   '#8b5cf6',
  APPROVED:   '#10b981',
  RETURNED:   '#f59e0b',
  REJECTED:   '#ef4444',
  CANCELLED:  '#6b7280',
}

// ── stat card ─────────────────────────────────────────────────────────────────
function StatCard({ icon: Icon, label, value, color, sub }: { icon: any; label: any; value: any; color: any; sub?: any }) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5 flex items-start gap-4 shadow-sm">
      <div className="rounded-lg p-2.5 flex-shrink-0" style={{ background: color + '18' }}>
        <Icon className="h-5 w-5" style={{ color }} />
      </div>
      <div className="min-w-0">
        <p className="text-xs text-slate-500 font-medium uppercase tracking-wide">{label}</p>
        <p className="text-2xl font-bold text-slate-800 mt-0.5">{value}</p>
        {sub && <p className="text-xs text-slate-400 mt-0.5">{sub}</p>}
      </div>
    </div>
  )
}

// ── main page ─────────────────────────────────────────────────────────────────
export default function Page() {
  const [page, setPage] = useState(1)
  const [forceSpin, setForceSpin] = useState(false)

  const { data: allocData, isLoading: loadingAlloc, isFetching, refetch } = useQuery({
    queryKey: ['cp-budget-alloc'],
    queryFn: () => client.get('/forms/budget-allocation/records?page=1&page_size=500').then(r => r.data),
  })

  const handleRefresh = () => {
    setForceSpin(true)
    refetch()
    setTimeout(() => setForceSpin(false), 600)
  }
  const showSpin = isFetching || forceSpin

  const { data: usersData } = useQuery({
    queryKey: ['cp-users'],
    queryFn: () => client.get('/users').then(r => r.data),
  })

  const items = allocData?.items ?? []
  const totalRecords = allocData?.total ?? 0
  const totalAmount = items.reduce((s, r) => s + (r.amount || 0), 0)
  const approved    = items.filter(r => r.status === 'APPROVED').length
  const pending     = items.filter(r => ['SUBMITTED', 'VERIFIED'].includes(r.status)).length

  // status distribution for chart
  const statusGroups = Object.entries(
    items.reduce((acc, r) => {
      acc[r.status] = (acc[r.status] || 0) + 1
      return acc
    }, {})
  ).map(([status, count]) => ({ status, count }))

  // recent 5 for table
  const recent = [...items].slice(0, 8)

  if (loadingAlloc) {
    return (
      <div className="flex items-center justify-center h-64">
        <RefreshCw className="h-6 w-6 animate-spin text-indigo-400" />
      </div>
    )
  }

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">

      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Budget Dashboard</h1>
          <p className="text-sm text-slate-500 mt-0.5">Sample custom page — live data from Budget Allocation</p>
        </div>
        <button
          onClick={handleRefresh}
          disabled={showSpin}
          className="btn-secondary flex items-center gap-2"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${showSpin ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          icon={FileText}
          label="Total Allocations"
          value={fmt(totalRecords)}
          color="#6366f1"
        />
        <StatCard
          icon={IndianRupee}
          label="Total Amount"
          value={fmt(totalAmount)}
          color="#10b981"
          sub="₹ (from fetched records)"
        />
        <StatCard
          icon={CheckCircle2}
          label="Approved"
          value={fmt(approved)}
          color="#10b981"
        />
        <StatCard
          icon={Clock}
          label="Pending Review"
          value={fmt(pending)}
          color="#f59e0b"
        />
      </div>

      {/* Chart + Users */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">

        {/* Status bar chart */}
        <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-700 mb-4">Records by Status</h2>
          {statusGroups.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-40 text-slate-400 gap-2">
              <AlertCircle className="h-8 w-8" />
              <p className="text-sm">No records yet</p>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={statusGroups} margin={{ top: 4, right: 8, bottom: 4, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="status" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip
                  contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #e2e8f0' }}
                />
                <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                  {statusGroups.map((entry) => (
                    <Cell key={entry.status} fill={STATUS_COLOR[entry.status] || '#6366f1'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* Users list */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-700 mb-3">System Users</h2>
          <div className="space-y-2">
            {(usersData ?? []).map(u => {
              const scope = u.user_scope || (u.branch_id ? 'BRANCH' : u.entity_id ? 'ENTITY' : 'SUPER')
              const scopeColor = { SUPER: '#6366f1', ENTITY: '#0ea5e9', BRANCH: '#10b981' }[scope] || '#94a3b8'
              return (
                <div key={u.id} className="flex items-center gap-2.5">
                  <div
                    className="h-7 w-7 rounded-full flex items-center justify-center text-[10px] font-bold text-white flex-shrink-0"
                    style={{ background: scopeColor }}
                  >
                    {u.full_name?.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-slate-700 truncate">{u.full_name}</p>
                    <p className="text-[10px] text-slate-400">{u.login_id}</p>
                  </div>
                  <span
                    className="text-[9px] font-semibold px-1.5 py-0.5 rounded-full uppercase tracking-wide flex-shrink-0"
                    style={{ background: scopeColor + '18', color: scopeColor }}
                  >
                    {scope}
                  </span>
                </div>
              )
            })}
            {(!usersData || usersData.length === 0) && (
              <p className="text-xs text-slate-400 text-center py-4">No users found</p>
            )}
          </div>
        </div>
      </div>

      {/* Recent records table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100">
          <h2 className="text-sm font-semibold text-slate-700">Recent Budget Allocations</h2>
        </div>
        {recent.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-32 text-slate-400 gap-2">
            <AlertCircle className="h-6 w-6" />
            <p className="text-sm">No records found</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 uppercase tracking-wide">
                <tr>
                  <th className="px-4 py-2.5 text-left font-medium">Record #</th>
                  <th className="px-4 py-2.5 text-left font-medium">Source Authority</th>
                  <th className="px-4 py-2.5 text-right font-medium">Amount (₹)</th>
                  <th className="px-4 py-2.5 text-left font-medium">Status</th>
                  <th className="px-4 py-2.5 text-left font-medium">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recent.map(r => (
                  <tr key={r.id} className="hover:bg-slate-50 transition-colors">
                    <td className="px-4 py-2.5 font-mono text-xs text-indigo-600">{r.record_number || `#${r.id}`}</td>
                    <td className="px-4 py-2.5 text-slate-700 max-w-[180px] truncate">{r.source_authority || '—'}</td>
                    <td className="px-4 py-2.5 text-right font-medium text-slate-800">{r.amount ? fmt(r.amount) : '—'}</td>
                    <td className="px-4 py-2.5">
                      <span
                        className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase"
                        style={{
                          background: (STATUS_COLOR[r.status] || '#94a3b8') + '18',
                          color: STATUS_COLOR[r.status] || '#94a3b8',
                        }}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-slate-500 text-xs">
                      {r.allocation_date || r.created_at?.slice(0, 10) || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

    </div>
  )
}
