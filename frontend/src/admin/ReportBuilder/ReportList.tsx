import React, { useState, useMemo, useEffect, useRef } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import {
  Plus, Play, Edit2, Trash2, Download, BarChart2, Table2,
  Layers, Activity, PieChart, TrendingUp, Search, X,
  Loader2, FileBarChart2, FileText, ChevronDown, Check,
} from 'lucide-react'
import { reportApi } from '../../core/api/reportApi'
import { toast } from 'sonner'
import TourButton from '../TourButton'
import client from '../../core/api/client'


const TYPE_CONFIG = {
  TABLE: { label: 'Table', icon: Table2, bg: 'rgba(249,115,22,0.1)', icon_color: '#f97316', border: 'rgba(249,115,22,0.2)' },
  BAR: { label: 'Bar', icon: BarChart2, bg: 'rgba(59,130,246,0.1)', icon_color: '#3b82f6', border: 'rgba(59,130,246,0.2)' },
  LINE: { label: 'Line', icon: Activity, bg: 'rgba(16,185,129,0.1)', icon_color: '#10b981', border: 'rgba(16,185,129,0.2)' },
  PIE: { label: 'Pie', icon: PieChart, bg: 'rgba(139,92,246,0.1)', icon_color: '#8b5cf6', border: 'rgba(139,92,246,0.2)' },
  CARD: { label: 'Card', icon: TrendingUp, bg: 'rgba(245,158,11,0.1)', icon_color: '#f59e0b', border: 'rgba(245,158,11,0.2)' },
}
const DEFAULT_TYPE = TYPE_CONFIG.TABLE

// ─── Delete Confirm Modal ─────────────────────────────────────────────────────

function DeleteConfirmModal({ report, onClose, onConfirm, deleting }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ background: 'rgba(15,14,28,0.7)', backdropFilter: 'blur(4px)' }}
      onClick={e => e.target === e.currentTarget && onClose()}
    >
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden">
        <div className="px-5 py-4 flex items-center gap-3"
          style={{ background: 'linear-gradient(135deg, #ef4444, #b91c1c)' }}>
          <div className="w-8 h-8 rounded-xl flex items-center justify-center"
            style={{ background: 'rgba(255,255,255,0.2)' }}>
            <Trash2 className="h-4 w-4 text-white" />
          </div>
          <p className="text-white font-bold text-sm">Delete Report</p>
        </div>
        <div className="p-5">
          <p className="text-sm text-slate-700 mb-1">
            Delete <span className="font-semibold">"{report.report_name}"</span>?
          </p>
          <p className="text-xs text-slate-400">This action cannot be undone.</p>
        </div>
        <div className="px-5 pb-5 flex gap-2 justify-end">
          <button onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors">
            Cancel
          </button>
          <button
            onClick={onConfirm}
            disabled={deleting}
            className="flex items-center gap-2 px-4 py-2 text-sm font-bold text-white rounded-xl disabled:opacity-60"
            style={{ background: '#ef4444' }}>
            {deleting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
            Delete
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Report Card ──────────────────────────────────────────────────────────────

function ReportCard({ report, onRun, onEdit, onDelete }) {
  const [hovered, setHovered] = useState(false)
  const tc = TYPE_CONFIG[report.chart_type] || DEFAULT_TYPE
  const Icon = tc.icon

  const handleExport = async () => {
    try {
      const response = await client.get(`/reports/${report.id}/export`, {
        params: { format: 'pdf' },
        responseType: 'blob',
      })
      const blob = new Blob([response.data], { type: String(response.headers['content-type'] || 'application/pdf') })
      const url = window.URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `${report.report_name}.pdf`
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.URL.revokeObjectURL(url)
    } catch (e) {
      alert('Export failed. Please try again.')
    }
  }
  return (
    <div
      className="rounded-2xl transition-all duration-200 flex flex-col"
      style={{
        background: '#fff',
        border: hovered ? `1px solid ${tc.border.replace('0.2', '0.5')}` : '1px solid #e8eaf0',
        boxShadow: hovered
          ? `0 8px 32px ${tc.bg}, 0 2px 8px rgba(0,0,0,0.06)`
          : '0 1px 4px rgba(0,0,0,0.04)',
        transform: hovered ? 'translateY(-2px)' : 'translateY(0)',
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div className="p-5 flex-1">
        {/* Header row */}
        <div className="flex items-start justify-between mb-3">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
            style={{ background: tc.bg }}>
            <Icon className="h-5 w-5" style={{ color: tc.icon_color }} />
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full"
              style={{ background: tc.bg, color: tc.icon_color, border: `1px solid ${tc.border}` }}>
              {tc.label}
            </span>
            {report.is_dashboard && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full"
                style={{ background: 'rgba(99,102,241,0.1)', color: '#6366f1', border: '1px solid rgba(99,102,241,0.2)' }}>
                Dashboard
              </span>
            )}
          </div>
        </div>

        {/* Name + code */}
        <p className="font-bold text-slate-900 leading-tight mb-0.5" style={{ fontSize: '15px' }}>
          {report.report_name}
        </p>
        <p className="text-[11px] font-mono text-slate-400 mb-2">{report.report_code}</p>

        {report.description && (
          <p className="text-xs text-slate-500 leading-relaxed line-clamp-2">{report.description}</p>
        )}
      </div>

      {/* Card footer */}
      <div className="px-5 pb-4 flex items-center gap-2 mt-auto">
        <button
          onClick={() => onRun(report.id)}
          className="flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-bold rounded-xl text-white transition-all"
          style={{ background: `linear-gradient(135deg, ${tc.icon_color}, ${tc.icon_color}dd)`, boxShadow: `0 2px 8px ${tc.bg}` }}
          onMouseEnter={e => e.currentTarget.style.transform = 'translateY(-1px)'}
          onMouseLeave={e => e.currentTarget.style.transform = ''}>
          <Play className="h-3.5 w-3.5" />
          Run
        </button>
        <button
          onClick={() => onEdit(report.id)}
          className="p-2 rounded-xl transition-all"
          style={{ color: '#6366f1', background: 'rgba(99,102,241,0.08)', border: '1px solid rgba(99,102,241,0.15)' }}
          onMouseEnter={e => e.currentTarget.style.background = 'rgba(99,102,241,0.15)'}
          onMouseLeave={e => e.currentTarget.style.background = 'rgba(99,102,241,0.08)'}
          title="Edit">
          <Edit2 className="h-3.5 w-3.5" />
        </button>
        {report.export_allowed && (
          <button
            onClick={handleExport}
            className="p-2 rounded-xl transition-all"
            style={{ color: '#10b981', background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.15)' }}
            onMouseEnter={e => e.currentTarget.style.background = 'rgba(16,185,129,0.15)'}
            onMouseLeave={e => e.currentTarget.style.background = 'rgba(16,185,129,0.08)'}
            title="Export CSV">
            <Download className="h-3.5 w-3.5" />
          </button>
        )}
        <button
          onClick={() => onDelete(report)}
          className="p-2 rounded-xl transition-all"
          style={{ color: '#fca5a5', background: '#fff5f5', border: '1px solid #fee2e2' }}
          onMouseEnter={e => { e.currentTarget.style.background = '#fee2e2'; e.currentTarget.style.color = '#ef4444' }}
          onMouseLeave={e => { e.currentTarget.style.background = '#fff5f5'; e.currentTarget.style.color = '#fca5a5' }}
          title="Delete">
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  )
}

// ─── Main ReportList ──────────────────────────────────────────────────────────

const CHART_FILTERS = ['ALL', 'TABLE', 'BAR', 'LINE', 'PIE', 'CARD']

export default function ReportList() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState('ALL')
  const [deleteTarget, setDeleteTarget] = useState<any>(null)
  const [deleting, setDeleting] = useState(false)

  const [showTemplateMenu, setShowTemplateMenu] = useState(false)
  const [templates, setTemplates] = useState<any[]>([])
  const templateMenuRef = useRef<any>(null)

  const loadTemplates = () => {
    client.get('/report-header-footer').then(res => setTemplates(res.data))
  }

  useEffect(() => {
    if (showTemplateMenu) loadTemplates()
  }, [showTemplateMenu])

  useEffect(() => {
    if (!showTemplateMenu) return
    const h = (e) => { if (!templateMenuRef.current?.contains(e.target)) setShowTemplateMenu(false) }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [showTemplateMenu])

  const handleQuickSwitch = async (id) => {
    await client.put(`/report-header-footer/${id}/set-primary`)
    loadTemplates()
    setShowTemplateMenu(false)
  }

  const { data: reports = [], isLoading } = useQuery({
    queryKey: ['reports'],
    queryFn: reportApi.list,
  })

  const deleteMutation = useMutation({
    mutationFn: reportApi.delete,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['reports'] })
      toast.success('Report deleted')
    },
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Delete failed'),
  })

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await deleteMutation.mutateAsync(deleteTarget.id)
      setDeleteTarget(null)
    } finally {
      setDeleting(false)
    }
  }

  const filtered = useMemo<any>(() => {
    let list = reports
    if (search.trim()) {
      const q = search.toLowerCase()
      list = list.filter(r =>
        r.report_name.toLowerCase().includes(q) ||
        r.report_code.toLowerCase().includes(q) ||
        (r.description || '').toLowerCase().includes(q)
      )
    }
    if (typeFilter !== 'ALL') list = list.filter(r => r.chart_type === typeFilter)
    return list
  }, [reports, search, typeFilter])

  return (
    <div className="min-h-full" style={{ background: '#f8f9fc' }}>
      <div className="p-6 space-y-5">

        {/* ── Page header ── */}
        <div id="rb-header" className="flex items-start justify-between">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl flex items-center justify-center flex-shrink-0"
              style={{
                background: 'linear-gradient(135deg, #f97316 0%, #ea580c 100%)',
                boxShadow: '0 6px 20px rgba(249,115,22,0.4)',
              }}>
              <FileBarChart2 className="h-6 w-6 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">Report Builder</h1>
              <p className="text-sm text-slate-400 mt-0.5">
                {reports.length} report{reports.length !== 1 ? 's' : ''} saved
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <TourButton pageKey="reports" />
            <button
              id="rb-views-btn"
              onClick={() => navigate('/admin/reports/views')}
              className="flex items-center gap-1.5 text-sm font-semibold px-3 py-2.5 rounded-xl transition-all"
              style={{ color: '#8b5cf6', background: 'rgba(139,92,246,0.08)', border: '1px solid rgba(139,92,246,0.2)' }}
              onMouseEnter={e => e.currentTarget.style.background = 'rgba(139,92,246,0.15)'}
              onMouseLeave={e => e.currentTarget.style.background = 'rgba(139,92,246,0.08)'}>
              <Layers className="h-4 w-4" />
              Manage Views
            </button>
            <div className="relative flex items-stretch" ref={templateMenuRef}>
              <button
                onClick={() => navigate('/admin/reports/header-footer')}
                className="flex items-center gap-1.5 text-sm font-semibold pl-3 pr-2 py-2.5 rounded-l-xl transition-all"
                style={{ color: '#0891b2', background: 'rgba(8,145,178,0.08)', border: '1px solid rgba(8,145,178,0.2)', borderRight: 'none' }}
                onMouseEnter={e => e.currentTarget.style.background = 'rgba(8,145,178,0.15)'}
                onMouseLeave={e => e.currentTarget.style.background = 'rgba(8,145,178,0.08)'}>
                <FileText className="h-4 w-4" />
                Header & Footer
              </button>
              <button
                onClick={() => setShowTemplateMenu(s => !s)}
                className="flex items-center px-1.5 rounded-r-xl transition-all"
                style={{ color: '#0891b2', background: 'rgba(8,145,178,0.08)', border: '1px solid rgba(8,145,178,0.2)' }}
                onMouseEnter={e => e.currentTarget.style.background = 'rgba(8,145,178,0.15)'}
                onMouseLeave={e => e.currentTarget.style.background = 'rgba(8,145,178,0.08)'}>
                <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showTemplateMenu ? 'rotate-180' : ''}`} />
              </button>

              {showTemplateMenu && (
                <div className="absolute top-full left-0 mt-1 z-30 w-64 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
                  <div className="px-3 py-2 border-b border-slate-100 bg-slate-50">
                    <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wide">Switch Primary Template</p>
                  </div>
                  <div className="max-h-64 overflow-y-auto">
                    {templates.map(t => (
                      <button
                        key={t.id}
                        onClick={() => handleQuickSwitch(t.id)}
                        className="w-full flex items-center justify-between px-3 py-2 text-xs text-left hover:bg-slate-50 transition-colors">
                        <span className={t.is_primary ? 'font-semibold text-cyan-700' : 'text-slate-600'}>{t.name}</span>
                        {t.is_primary && <Check className="h-3.5 w-3.5 text-cyan-600" />}
                      </button>
                    ))}
                    {!templates.length && (
                      <p className="px-3 py-3 text-xs text-slate-400 text-center">No templates yet</p>
                    )}
                  </div>
                </div>
              )}
            </div>
            <button
              id="rb-new-btn"
              onClick={() => navigate('/admin/reports/new')}
              className="flex items-center gap-2 px-4 py-2.5 text-sm font-bold text-white rounded-xl transition-all"
              style={{
                background: 'linear-gradient(135deg, #f97316, #ea580c)',
                boxShadow: '0 4px 14px rgba(249,115,22,0.4)',
              }}
              onMouseEnter={e => e.currentTarget.style.transform = 'translateY(-1px)'}
              onMouseLeave={e => e.currentTarget.style.transform = ''}>
              <Plus className="h-4 w-4" />
              New Report
            </button>
          </div>
        </div>

        {/* ── Search + filter bar ── */}
        {reports.length > 0 && (
          <div className="flex items-center gap-3 flex-wrap">
            <div id="rb-search" className="relative flex-1 min-w-48 max-w-xs">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search reports…"
                className="w-full pl-9 pr-8 py-2 text-sm border border-slate-200 rounded-xl outline-none transition-all bg-white"
                onFocus={e => { e.currentTarget.style.borderColor = '#f97316'; e.currentTarget.style.boxShadow = '0 0 0 3px rgba(249,115,22,0.1)' }}
                onBlur={e => { e.currentTarget.style.borderColor = '#e2e8f0'; e.currentTarget.style.boxShadow = 'none' }}
              />
              {search && (
                <button onClick={() => setSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <div id="rb-type-filter" className="flex items-center gap-1.5 flex-wrap">
              {CHART_FILTERS.map(f => {
                const tc = f !== 'ALL' ? TYPE_CONFIG[f] : null
                return (
                  <button
                    key={f}
                    onClick={() => setTypeFilter(f)}
                    className="px-3 py-1.5 text-xs font-semibold rounded-xl transition-all"
                    style={typeFilter === f
                      ? tc
                        ? { background: tc.bg, color: tc.icon_color, border: `1px solid ${tc.border}` }
                        : { background: 'rgba(249,115,22,0.1)', color: '#f97316', border: '1px solid rgba(249,115,22,0.25)' }
                      : { background: '#f1f5f9', color: '#64748b', border: '1px solid transparent' }}>
                    {f === 'ALL' ? 'All' : (TYPE_CONFIG[f]?.label || f)}
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {/* ── Content ── */}
        {isLoading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin" style={{ color: '#f97316' }} />
          </div>
        ) : reports.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="w-20 h-20 rounded-3xl flex items-center justify-center mb-5"
              style={{ background: 'linear-gradient(135deg, rgba(249,115,22,0.1), rgba(234,88,12,0.05))' }}>
              <BarChart2 className="h-10 w-10" style={{ color: 'rgba(249,115,22,0.3)' }} />
            </div>
            <p className="text-base font-semibold text-slate-600 mb-1">No reports yet</p>
            <p className="text-sm text-slate-400 mb-6">Build your first report using SQL or the visual query builder</p>
            <button
              onClick={() => navigate('/admin/reports/new')}
              className="flex items-center gap-2 px-5 py-2.5 text-sm font-bold text-white rounded-xl"
              style={{ background: 'linear-gradient(135deg, #f97316, #ea580c)', boxShadow: '0 4px 14px rgba(249,115,22,0.4)' }}>
              <Plus className="h-4 w-4" />
              Create First Report
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <p className="text-sm font-medium text-slate-500 mb-1">No reports match your search</p>
            <button onClick={() => { setSearch(''); setTypeFilter('ALL') }}
              className="text-xs text-slate-400 hover:text-slate-600 underline mt-1">
              Clear filters
            </button>
          </div>
        ) : (
          <div id="rb-grid" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.map(r => (
              <ReportCard
                key={r.id}
                report={r}
                onRun={id => navigate(`/admin/reports/${id}/run`)}
                onEdit={id => navigate(`/admin/reports/${id}`)}
                onDelete={setDeleteTarget}
              />
            ))}
          </div>
        )}
      </div>

      {/* ── Delete modal ── */}
      {deleteTarget && (
        <DeleteConfirmModal
          report={deleteTarget}
          onClose={() => setDeleteTarget(null)}
          onConfirm={handleDelete}
          deleting={deleting}
        />
      )}
    </div>
  )
}
