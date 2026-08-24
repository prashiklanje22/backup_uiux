import React, { useState, useEffect, useMemo } from 'react'
import { toast } from 'sonner'
import { useNavigate, useParams, useLocation } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { adminApi } from '../../core/api/adminApi'
import { workflowAdminApi } from '../../core/api/workflowAdminApi'
import client from '../../core/api/client'
import ColumnEditor from './ColumnEditor'
import SearchableSelect from '../../components/SearchableSelect'
import TranslationsInput from '../i18n/TranslationsInput'
import {
  ArrowLeft, Plus, Edit2, Trash2, ArrowUp, ArrowDown, GitBranch,
  Zap, Eye, Loader2, CheckCircle, Layout, BookOpen, Check, X, Layers, Search,
  ListOrdered, AlignStartVertical, PanelTopOpen, ChevronDown, ChevronRight, LayoutGrid, SlidersHorizontal,
} from 'lucide-react'

const EMPTY_TABLE = {
  table_code: '', table_name: '', display_name: '',
  module_code: '', icon: '', workflow_code: '', number_prefix: '', order_index: 0,
  form_type: 'SINGLE', form_kind: 'TRANSACTION', show_document_panel: true, lines_table_code: '', link_columns: [], batch_config: {}, relation_config: { levels: [], cascade: true }, child_collections: [],
  line_entry_mode: 'MODAL',
  base_table_code: '', fixed_filters: {},
  is_transaction: false, t_code_id: '', doc_series_id: '',
  // FILTER_GRID config
  grid_query_mode: 'STRUCTURED', grid_raw_sql: '', grid_empty_state: 'SHOW_ALL',
  grid_apply_mode: 'LIVE', grid_add_visible: true, grid_page_size: 25,
  grid_insert_mode: 'SELF', grid_insert_target: '', grid_add_position: 'HEADER',
  // FILTER_GRID button + display config
  grid_search_label: 'Search', grid_clear_label: 'Clear',
  grid_search_color: '', grid_search_style: 'filled',
  grid_display_columns: '',
  // Table-source form
  source_type: 'LIBRARY',
  source_tables: [],
  display_sql: null,
  // WIZARD / TABBED save mode
  step_save_mode: 'FINAL',
}

// Form-type catalog — shared by the picker grid and the collapsed-header label lookup
const FORM_TYPES = [
  { val: 'SINGLE',      emoji: '📋', label: 'Master Form',          desc: 'All fields on one page, grouped by section' },
  { val: 'HEAD_LINES',  emoji: '📊', label: 'Master-Detail + Grid', desc: 'Header fields + dynamic line items grid' },
  { val: 'WIZARD',      emoji: '🚂', label: 'Train Form (Wizard)',   desc: 'Multi-step form — sections become sequential steps' },
  { val: 'TABBED',      emoji: '🗂️', label: 'Tab Form',             desc: 'Sections shown as horizontal tabs' },
  { val: 'SHUTTLE',     emoji: '🔀', label: 'Shuttle Form',          desc: 'Two-panel pick-list selection form' },
  { val: 'FILTER_GRID', emoji: '🔍', label: 'Filter Grid',           desc: 'Search filters + results grid, no save form' },
  { val: 'BATCH_GRID',  emoji: '🧾', label: 'Batch + Lines Grid',    desc: 'One batch (head) + many lines in a single self-referencing table' },
  { val: 'RELATION',    emoji: '🌳', label: 'Relation Entry',         desc: 'Hierarchy of up to 5 levels + shuttle at the leaf (chart of accounts, mapping tables)' },
]

// ─── Stage → Role editor (global cfg_stage_role, shared with the Stage Roles menu) ──

function StageRoleEditor({ stageCode, stageName, stageColor, allRoles }) {
  const qc = useQueryClient()
  const { data: cur = [] } = useQuery({
    queryKey: ['stage-roles', stageCode],
    queryFn:  () => workflowAdminApi.getStageRoles(stageCode),
    staleTime: 30_000,
  })
  const selected = useMemo<any>(() => new Set(cur.map(r => r.role_code)), [cur])
  const mut = useMutation({
    mutationFn: (codes: any) => workflowAdminApi.setStageRoles(stageCode, codes),
    onSuccess:  () => qc.invalidateQueries({ queryKey: ['stage-roles', stageCode] }),
    onError:    (e: any) => toast.error(e?.response?.data?.detail || "Failed to save stage roles"),
  })
  const toggle = (rc) => {
    const next = new Set(selected)
    next.has(rc) ? next.delete(rc) : next.add(rc)
    mut.mutate([...next])
  }
  const clr = stageColor || '#6366f1'
  return (
    <div className="rounded-lg border border-slate-200 p-2.5">
      <div className="flex items-center gap-1.5 mb-1.5">
        <span className="w-2 h-2 rounded-full" style={{ background: clr }} />
        <span className="text-xs font-semibold" style={{ color: clr }}>{stageName || stageCode}</span>
        <span className="text-[10px] text-slate-400">— click a role to assign / remove ({selected.size} assigned)</span>
        {mut.isPending && <Loader2 className="h-3 w-3 animate-spin text-slate-400" />}
      </div>
      <div className="flex flex-wrap gap-1">
        {allRoles.length === 0 && <span className="text-[11px] text-slate-400">No roles</span>}
        {allRoles.map(r => {
          const on = selected.has(r.role_code)
          return (
            <button key={r.role_code} type="button" onClick={() => toggle(r.role_code)}
              title={on ? 'Click to remove from this stage' : 'Click to assign to this stage'}
              className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border transition-all cursor-pointer hover:shadow-sm"
              style={on
                ? { background: '#eef2ff', color: '#4338ca', borderColor: '#a5b4fc' }
                : { background: '#f8fafc', color: '#64748b', borderColor: '#e2e8f0' }}>
              {on ? <Check className="h-2.5 w-2.5" /> : <Plus className="h-2.5 w-2.5 opacity-60" />}
              {r.role_name || r.role_code}
            </button>
          )
        })}
      </div>
    </div>
  )
}

// ─── Steps / Tabs Manager (kept for reference; rendering moved to FormBuilder) ──

function StepsManager({ formType, columns, tableCode, onColumnsUpdated, pendingSteps, onPendingStepsChange }) {
  const [renaming,    setRenaming]    = useState<any>(null) // { type:'step'|'section', stepName, secName?, newName }
  const [saving,      setSaving]      = useState(false)
  const [expanded,    setExpanded]    = useState(new Set())
  const [addingStep,  setAddingStep]  = useState(false)
  const [newStepName, setNewStepName] = useState('')

  // Build hierarchy: step → sections → field counts
  const stepsData = useMemo<any>(() => {
    const map = new Map()
    columns.forEach(col => {
      const sn   = col.section_name || ''
      const step = sn.includes('||') ? sn.split('||')[0].trim() : sn.trim()
      const sec  = sn.includes('||') ? sn.split('||').slice(1).join('||').trim() : ''
      if (!step) return
      if (!map.has(step)) map.set(step, { total: 0, secMap: new Map(), unsectioned: 0 })
      const d = map.get(step)
      d.total++
      if (sec) d.secMap.set(sec, (d.secMap.get(sec) || 0) + 1)
      else     d.unsectioned++
    })
    return [...map.entries()].map(([name, d]) => ({
      name,
      total:       d.total,
      unsectioned: d.unsectioned,
      sections:    [...d.secMap.entries()].map(([sn, cnt]) => ({ name: sn, count: cnt })),
    }))
  }, [columns])

  // Auto-expand steps that have sections
  useEffect(() => {
    setExpanded(new Set(stepsData.filter(s => s.sections.length > 0).map(s => s.name)))
  }, []) // eslint-disable-line

  const toggle = name => setExpanded(prev => {
    const n = new Set(prev); n.has(name) ? n.delete(name) : n.add(name); return n
  })

  const addStep = () => {
    const name = newStepName.trim()
    if (!name) return
    if (stepsData.find(s => s.name === name) || pendingSteps.includes(name)) return
    onPendingStepsChange(prev => [...prev, name])
    setNewStepName('')
    setAddingStep(false)
  }

  const deletePendingStep = name => onPendingStepsChange(prev => prev.filter(s => s !== name))

  const deleteRealStep = async (step) => {
    const msg = `Delete step "${step.name}"? The ${step.total} column${step.total !== 1 ? 's' : ''} in this step will have their step assignment cleared.`
    if (!window.confirm(msg)) return
    setSaving(true)
    const updatedCols = [...columns]
    const toUpdate = columns.filter(col => {
      const sn = col.section_name || ''
      const s  = sn.includes('||') ? sn.split('||')[0].trim() : sn.trim()
      return s === step.name
    })
    try {
      for (const col of toUpdate) {
        await adminApi.updateColumn(tableCode, col.id, { ...col, section_name: '' })
        const i = updatedCols.findIndex(c => c.id === col.id)
        if (i !== -1) updatedCols[i] = { ...updatedCols[i], section_name: '' }
      }
      onColumnsUpdated([...updatedCols])
    } catch (e) { console.error('Delete step failed', e) }
    setSaving(false)
  }

  const doRename = async () => {
    const newName = renaming?.newName?.trim()
    if (!newName || !renaming) { setRenaming(null); return }
    setSaving(true)
    const updatedCols = [...columns]
    try {
      if (renaming.type === 'step') {
        if (newName === renaming.stepName) { setRenaming(null); setSaving(false); return }
        const toUpdate = columns.filter(col => {
          const sn   = col.section_name || ''
          const step = sn.includes('||') ? sn.split('||')[0].trim() : sn.trim()
          return step === renaming.stepName
        })
        for (const col of toUpdate) {
          const sn    = col.section_name || ''
          const newSN = sn.includes('||') ? `${newName} || ${sn.split('||').slice(1).join('||').trim()}` : newName
          await adminApi.updateColumn(tableCode, col.id, { ...col, section_name: newSN })
          const i = updatedCols.findIndex(c => c.id === col.id)
          if (i !== -1) updatedCols[i] = { ...updatedCols[i], section_name: newSN }
        }
      } else {
        if (newName === renaming.secName) { setRenaming(null); setSaving(false); return }
        const toUpdate = columns.filter(col => {
          const sn   = col.section_name || ''
          const step = sn.includes('||') ? sn.split('||')[0].trim() : sn.trim()
          const sec  = sn.includes('||') ? sn.split('||').slice(1).join('||').trim() : ''
          return step === renaming.stepName && sec === renaming.secName
        })
        for (const col of toUpdate) {
          const sn    = col.section_name || ''
          const step  = sn.split('||')[0].trim()
          const newSN = `${step} || ${newName}`
          await adminApi.updateColumn(tableCode, col.id, { ...col, section_name: newSN })
          const i = updatedCols.findIndex(c => c.id === col.id)
          if (i !== -1) updatedCols[i] = { ...updatedCols[i], section_name: newSN }
        }
      }
      onColumnsUpdated([...updatedCols])
    } catch (e) { console.error('Rename failed', e) }
    setSaving(false)
    setRenaming(null)
  }

  const entityLabel = formType === 'WIZARD' ? 'Wizard Steps' : 'Tabs'
  const entitySing  = formType === 'WIZARD' ? 'step' : 'tab'

  const RenameControls = () => (
    <>
      <button onClick={doRename} disabled={saving}
        className="h-6 w-6 flex-shrink-0 flex items-center justify-center bg-indigo-600 text-white rounded hover:bg-indigo-700 disabled:opacity-50">
        {saving ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
      </button>
      <button onClick={() => setRenaming(null)}
        className="h-6 w-6 flex-shrink-0 flex items-center justify-center text-slate-400 hover:text-slate-600 rounded">
        <X className="h-3 w-3" />
      </button>
    </>
  )

  const totalSteps = stepsData.length + pendingSteps.filter(n => !stepsData.find(s => s.name === n)).length

  return (
    <div className="border border-indigo-200 rounded-xl overflow-hidden bg-white">
      {/* Header */}
      <div className="px-4 py-2.5 bg-indigo-50/80 border-b border-indigo-200 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-shrink-0">
          <span className="text-[11px] font-bold text-indigo-600 uppercase tracking-wider">{entityLabel}</span>
          <span className="text-[10px] text-indigo-400">({totalSteps})</span>
        </div>
        {addingStep ? (
          <div className="flex items-center gap-1 flex-1 justify-end">
            <input
              autoFocus
              className="border border-indigo-300 rounded px-2 py-1 text-xs w-32 focus:outline-none focus:border-indigo-500"
              placeholder={`${entitySing} name…`}
              value={newStepName}
              onChange={e => setNewStepName(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') addStep(); if (e.key === 'Escape') { setAddingStep(false); setNewStepName('') } }}
            />
            <button onClick={addStep}
              className="h-6 w-6 flex items-center justify-center bg-indigo-600 text-white rounded hover:bg-indigo-700">
              <Check className="h-3 w-3" />
            </button>
            <button onClick={() => { setAddingStep(false); setNewStepName('') }}
              className="h-6 w-6 flex items-center justify-center text-slate-400 hover:text-slate-600 rounded">
              <X className="h-3 w-3" />
            </button>
          </div>
        ) : (
          <button
            onClick={() => setAddingStep(true)}
            className="flex items-center gap-1 text-[11px] text-indigo-600 hover:text-indigo-800 px-2 py-1 border border-dashed border-indigo-300 rounded hover:bg-indigo-50 transition-colors">
            <Plus className="h-3 w-3" /> Add {entitySing}
          </button>
        )}
      </div>

      {/* Steps */}
      <div className="divide-y divide-slate-100">
        {stepsData.map((step, si) => {
          const isExp     = expanded.has(step.name)
          const isRenStep = renaming?.type === 'step' && renaming?.stepName === step.name
          const hasSecs   = step.sections.length > 0

          const stepFields = columns.filter(col => {
            const sn = col.section_name || ''
            const s  = sn.includes('||') ? sn.split('||')[0].trim() : sn.trim()
            return s === step.name
          })

          return (
            <div key={step.name}>
              {/* ── Step row ── */}
              <div className="flex items-center gap-2 px-3 py-2.5 hover:bg-slate-50/60 group">
                {/* Expand toggle */}
                <button
                  onClick={() => toggle(step.name)}
                  className="flex-shrink-0 w-5 h-5 flex items-center justify-center rounded transition-colors cursor-pointer hover:bg-indigo-100 text-slate-400">
                  {isExp ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                </button>

                {/* Step index */}
                <span className="text-[11px] font-bold text-indigo-400 w-5 text-center flex-shrink-0">{si + 1}</span>

                {/* Name / rename */}
                {isRenStep ? (
                  <div className="flex items-center gap-1.5 flex-1">
                    <input autoFocus className="input text-sm py-1 px-2 h-7 flex-1"
                      value={renaming.newName}
                      onChange={e => setRenaming(r => ({ ...r, newName: e.target.value }))}
                      onKeyDown={e => { if (e.key === 'Enter') doRename(); if (e.key === 'Escape') setRenaming(null) }}
                    />
                    <RenameControls />
                  </div>
                ) : (
                  <div className="flex items-center gap-2 flex-1 min-w-0">
                    <span className="text-sm font-semibold text-slate-700 truncate">{step.name}</span>
                    {hasSecs && (
                      <span className="text-[10px] bg-indigo-50 border border-indigo-100 text-indigo-500 px-1.5 py-0.5 rounded-full">
                        {step.sections.length} section{step.sections.length !== 1 ? 's' : ''}
                      </span>
                    )}
                    <span className="text-[10px] text-slate-300 ml-0.5">{step.total} field{step.total !== 1 ? 's' : ''}</span>
                    <div className="ml-auto flex items-center gap-0.5 flex-shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button
                        onClick={() => setRenaming({ type: 'step', stepName: step.name, newName: step.name })}
                        className="p-1 text-slate-300 hover:text-indigo-500 rounded"
                        title="Rename step">
                        <Edit2 className="h-3 w-3" />
                      </button>
                      <button
                        onClick={() => deleteRealStep(step)}
                        disabled={saving}
                        className="p-1 text-slate-300 hover:text-red-500 rounded disabled:opacity-40"
                        title="Delete step">
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* ── Sections within step (expanded) ── */}
              {isExp && (
                <div className="bg-slate-50/40 border-t border-dashed border-slate-100 pl-12 pr-3 py-1.5 space-y-0.5">
                  {!hasSecs && stepFields.map(col => (
                    <div key={col.id} className="flex items-center gap-2 px-2 py-1">
                      <div className="w-4 flex-shrink-0 flex items-center">
                        <div className="h-px w-3 bg-slate-200" />
                        <div className="h-1.5 w-1.5 rounded-full bg-slate-300 ml-0.5" />
                      </div>
                      <span className="text-[11px] text-slate-500 truncate">{col.display_name || col.column_code}</span>
                      <span className="text-[10px] text-slate-300 ml-auto">{col.column_code}</span>
                    </div>
                  ))}
                  {step.sections.map(sec => {
                    const isRenSec = renaming?.type === 'section' && renaming?.stepName === step.name && renaming?.secName === sec.name
                    return (
                      <div key={sec.name} className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-white hover:shadow-sm group/sec transition-all">
                        <div className="w-4 flex-shrink-0 flex items-center">
                          <div className="h-px w-3 bg-indigo-200" />
                          <div className="h-1.5 w-1.5 rounded-full bg-indigo-300 ml-0.5" />
                        </div>
                        {isRenSec ? (
                          <div className="flex items-center gap-1.5 flex-1">
                            <input autoFocus className="input text-xs py-0.5 px-2 h-6 flex-1"
                              value={renaming.newName}
                              onChange={e => setRenaming(r => ({ ...r, newName: e.target.value }))}
                              onKeyDown={e => { if (e.key === 'Enter') doRename(); if (e.key === 'Escape') setRenaming(null) }}
                            />
                            <RenameControls />
                          </div>
                        ) : (
                          <>
                            <span className="text-xs text-slate-600 flex-1">{sec.name}</span>
                            <span className="text-[10px] text-slate-300">{sec.count} field{sec.count !== 1 ? 's' : ''}</span>
                            <button
                              onClick={() => setRenaming({ type: 'section', stepName: step.name, secName: sec.name, newName: sec.name })}
                              className="opacity-0 group-hover/sec:opacity-100 transition-opacity p-0.5 text-slate-300 hover:text-indigo-500 rounded">
                              <Edit2 className="h-2.5 w-2.5" />
                            </button>
                          </>
                        )}
                      </div>
                    )
                  })}
                  {step.unsectioned > 0 && (
                    <div className="flex items-center gap-2 px-2 py-1">
                      <div className="w-4 flex-shrink-0 flex items-center">
                        <div className="h-px w-3 bg-slate-200" />
                        <div className="h-1.5 w-1.5 rounded-full bg-slate-200 ml-0.5" />
                      </div>
                      <span className="text-[11px] text-slate-400 italic">{step.unsectioned} unsectioned field{step.unsectioned !== 1 ? 's' : ''}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )
        })}

        {/* Pending (empty) steps */}
        {pendingSteps
          .filter(name => !stepsData.find(s => s.name === name))
          .map((name, i) => (
            <div key={name} className="flex items-center gap-2 px-3 py-2.5 hover:bg-slate-50/60 group">
              <span className="flex-shrink-0 w-5 h-5" />
              <span className="text-[11px] font-bold text-indigo-300 w-5 text-center flex-shrink-0">
                {stepsData.length + i + 1}
              </span>
              <div className="flex items-center gap-2 flex-1 min-w-0">
                <span className="text-sm font-semibold text-slate-400 truncate">{name}</span>
                <span className="text-[9px] text-indigo-300 italic">empty</span>
                <button
                  onClick={() => deletePendingStep(name)}
                  className="ml-auto p-1 text-slate-200 hover:text-red-400 rounded opacity-0 group-hover:opacity-100 transition-opacity"
                  title="Remove">
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            </div>
          ))}

        {stepsData.length === 0 && pendingSteps.length === 0 && (
          <div className="px-4 py-5 text-xs text-slate-400">
            No {entityLabel.toLowerCase()} yet — click <strong>+ Add {entitySing}</strong> or set a <strong>Step</strong> name on any column.
          </div>
        )}
      </div>
    </div>
  )
}

// ─── Library Picker Modal ──────────────────────────────────────────────────────

function LibraryPickerModal({ fieldLibrary, existingColumns, onAdd, onClose }) {
  const [selected, setSelected] = useState(new Set())
  const [adding, setAdding] = useState(false)
  const [search, setSearch] = useState('')
  const [catFilter, setCatFilter] = useState('')

  const existingCodes = new Set(existingColumns.map(c => c.column_code))
  const available = fieldLibrary.filter(f => !existingCodes.has(f.field_code))
  const alreadyAdded = fieldLibrary.filter(f => existingCodes.has(f.field_code))

  const categories = [...new Set(available.map(f => f.category).filter(Boolean))].sort()

  const q = search.toLowerCase()
  const filtered = available.filter(f => {
    const matchCat = !catFilter || f.category === catFilter
    const matchQ = !q || (
      f.field_label.toLowerCase().includes(q) ||
      f.field_code.toLowerCase().includes(q) ||
      (f.ref_target || '').toLowerCase().includes(q) ||
      (f.data_type || '').toLowerCase().includes(q)
    )
    return matchCat && matchQ
  })
  const commonFields = filtered.filter(f => f.is_common_field)
  const customFields = filtered.filter(f => !f.is_common_field)

  const toggle = (code) => setSelected(s => {
    const n = new Set(s)
    n.has(code) ? n.delete(code) : n.add(code)
    return n
  })

  const selectAll = () => setSelected(new Set(filtered.map(f => f.field_code)))
  const clearAll  = () => setSelected(new Set())

  const handleAdd = async () => {
    if (selected.size === 0) return
    setAdding(true)
    const toAdd = fieldLibrary.filter(f => selected.has(f.field_code))
    await onAdd(toAdd)
    setAdding(false)
    onClose()
  }

  const FieldRow = ({ f }) => {
    const checked = selected.has(f.field_code)
    return (
      <label
        className={`flex items-center gap-3 px-3 py-2.5 rounded-lg cursor-pointer transition-colors
          ${checked ? 'bg-indigo-50 border border-indigo-200' : 'bg-white border border-slate-200 hover:bg-slate-50'}`}
      >
        <input
          type="checkbox"
          checked={checked}
          onChange={() => toggle(f.field_code)}
          className="h-4 w-4 text-indigo-600 flex-shrink-0"
        />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-slate-800 truncate">
            {f.is_common_field && <span className="mr-1">⭐</span>}
            {f.field_label}
          </p>
          <p className="text-xs text-slate-400 font-mono truncate">
            {f.field_code}
            {f.ref_type && <span className="ml-2 text-blue-500">{f.ref_type}→{f.ref_target}</span>}
            {!f.ref_type && <span className="ml-2">{f.data_type}</span>}
          </p>
        </div>
        {f.is_required && (
          <span className="text-[10px] text-red-500 font-semibold flex-shrink-0">REQ</span>
        )}
      </label>
    )
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 flex-shrink-0">
          <div>
            <h2 className="font-semibold text-slate-800 flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-indigo-600" />
              Add from Field Library
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">Select fields to add in bulk</p>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {available.length === 0 && alreadyAdded.length === 0 && (
            <p className="text-center text-slate-400 py-8 text-sm">No fields in the library yet. Add fields via Admin → Field Library.</p>
          )}

          {/* Category + Search row */}
          {available.length > 0 && (
            <div className="flex gap-2">
              <select
                value={catFilter}
                onChange={e => setCatFilter(e.target.value)}
                className="flex-shrink-0 border border-slate-200 rounded-lg px-2 py-2 text-sm bg-white focus:outline-none focus:border-indigo-400 text-slate-600"
              >
                <option value="">All categories</option>
                {categories.map((c: any) => (
                  <option key={c} value={c}>{c.replace(/_/g, ' ')}</option>
                ))}
              </select>
              <div className="relative flex-1">
                <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
                <input
                  className="w-full pl-8 pr-8 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-400"
                  placeholder="Search by name, type, target…"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  autoFocus
                />
                {search && (
                  <button type="button" onClick={() => setSearch('')} className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600">
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}

          {available.length > 0 && (
            <>
              {/* Select all / clear */}
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-500">{selected.size} selected</span>
                <div className="flex gap-2">
                  <button onClick={selectAll} className="text-xs text-indigo-600 hover:underline">Select all</button>
                  <span className="text-slate-300">|</span>
                  <button onClick={clearAll} className="text-xs text-slate-500 hover:underline">Clear</button>
                </div>
              </div>

              {/* Common fields */}
              {commonFields.length > 0 && (
                <div>
                  <p className="text-[11px] font-semibold text-amber-600 uppercase tracking-wide mb-2">⭐ Common Fields</p>
                  <div className="space-y-1.5">
                    {commonFields.map(f => <FieldRow key={f.field_code} f={f} />)}
                  </div>
                </div>
              )}

              {/* Custom fields */}
              {customFields.length > 0 && (
                <div>
                  <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide mb-2">Custom Fields</p>
                  <div className="space-y-1.5">
                    {customFields.map(f => <FieldRow key={f.field_code} f={f} />)}
                  </div>
                </div>
              )}

              {/* No search results */}
              {q && commonFields.length === 0 && customFields.length === 0 && (
                <p className="text-center text-slate-400 py-6 text-sm">No fields match <strong>"{search}"</strong></p>
              )}
            </>
          )}

          {/* Already added */}
          {alreadyAdded.length > 0 && (
            <div>
              <p className="text-[11px] font-semibold text-slate-300 uppercase tracking-wide mb-2">Already Added</p>
              <div className="space-y-1">
                {alreadyAdded.map(f => (
                  <div key={f.field_code} className="flex items-center gap-3 px-3 py-2 rounded-lg bg-slate-50 opacity-50">
                    <Check className="h-4 w-4 text-green-500 flex-shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm text-slate-500 truncate">{f.field_label}</p>
                      <p className="text-xs text-slate-300 font-mono truncate">{f.field_code}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex gap-2 justify-end px-5 py-4 border-t border-slate-200 flex-shrink-0">
          <button onClick={onClose} className="btn-secondary">Cancel</button>
          <button
            onClick={handleAdd}
            disabled={selected.size === 0 || adding}
            className="btn-primary flex items-center gap-1.5 disabled:opacity-50"
          >
            {adding ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            Add {selected.size > 0 ? `${selected.size} Field${selected.size > 1 ? 's' : ''}` : 'Selected'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Main TableEditor ──────────────────────────────────────────────────────────

export default function TableEditor() {
  const { tableCode } = useParams() as any
  const isNew = !tableCode || tableCode === 'new'
  const navigate = useNavigate()
  const location = useLocation()
  const qc = useQueryClient()
  // Enabled UI locales for the TranslationsInput widgets on this screen.
  const [_i18nLocales, _setI18nLocales] = useState<string[]>(['en', 'hi'])
  useEffect(() => {
    client.get('/auth/config').then(r => {
      const arr = r.data?.locales_enabled
      if (Array.isArray(arr) && arr.length) _setI18nLocales(arr)
    }).catch(() => { /* keep default */ })
  }, [])

  // Pre-fill from New Form setup modal (locks form_type + table_code)
  const presetData   = location.state?.preset_data  || null
  // Pre-fill module_code if navigated from "Add Form" in a module section
  const presetModule = location.state?.module_code  || ''
  // Pre-fill variant config when user clicks "Copy Variant" on an existing variant
  const copyFrom     = location.state?.copy_from    || null

  const [tableForm, setTableForm] = useState<any>(() => {
    if (presetData) {
      return {
        ...EMPTY_TABLE,
        table_code:   presetData.table_code   || '',
        display_name: presetData.display_name || '',
        table_name:   presetData.table_name   || '',
        module_code:  presetData.module_code  || '',
        form_type:    presetData.form_type    || 'SINGLE',
        form_kind:    (presetData.form_kind   || 'TRANSACTION').toUpperCase(),
        source_type:  presetData.source_type  || 'LIBRARY',
        source_tables: presetData.source_tables || [],
      }
    }
    if (copyFrom) {
      return {
        ...EMPTY_TABLE,
        module_code:      copyFrom.module_code || presetModule,
        base_table_code:  copyFrom.base_table_code || '',
        fixed_filters:    copyFrom.fixed_filters || {},
      }
    }
    return { ...EMPTY_TABLE, module_code: presetModule }
  })
  const [metaOpen, setMetaOpen] = useState(isNew || !!presetData)
  const [columns, setColumns]   = useState<any[]>([])
  const [editingCol, setEditingCol] = useState<any>(null)   // null=closed, false=new, obj=edit
  const [showLibraryPicker, setShowLibraryPicker] = useState(false)
  const [showGridSettings, setShowGridSettings] = useState(false)
  const [showCollectionsModal, setShowCollectionsModal] = useState(false)
  const [linkColsOpen, setLinkColsOpen] = useState(false)
  // Collapsible advanced sections in Form Definition — Source Tables opens on new
  // forms (picking tables is part of setup) and stays collapsed on edit to reduce clutter.
  const [sourceOpen, setSourceOpen]   = useState(isNew)
  const [variantOpen, setVariantOpen] = useState(false)
  // Form Type picker: expanded on new (must choose), collapsed on edit (locked; shows chosen type)
  const [formTypeOpen, setFormTypeOpen] = useState(isNew)
  const [srcColSel, setSrcColSel]         = useState<any>(() => {
    // Pre-populate from modal selections so user can see what they picked
    const cols = presetData?._cols_to_import || []
    if (!cols.length) return {}
    return cols.reduce((acc, col) => {
      if (!acc[col.table_name]) acc[col.table_name] = []
      acc[col.table_name].push(col.column_name)
      return acc
    }, {})
  })
  const [importingFrom, setImportingFrom] = useState<any>(null)
  const [expandedTables, setExpandedTables] = useState<any>(() => {
    // Auto-expand tables that had columns selected in modal
    const cols = presetData?._cols_to_import || []
    return new Set(cols.map(c => c.table_name))
  })
  const toggleTable = name => setExpandedTables(prev => { const n = new Set(prev); n.has(name) ? n.delete(name) : n.add(name); return n })
  const [showSqlPreview, setShowSqlPreview] = useState(false)
  const [sqlPreview, setSqlPreview]         = useState('')
  const [genResult, setGenResult] = useState<any>(null)
  const [generating, setGenerating] = useState(false)
  const [tableSaved, setTableSaved] = useState(false)
  const [activeColTab, setActiveColTab]   = useState('HEAD')  // 'HEAD' | 'LINES'
  const [linesColumns, setLinesColumns]   = useState<any[]>([])
  // Use getAllModules so Table Designer always shows every module (even with 0 forms)
  const { data: modules = [] } = useQuery({ queryKey: ['modules-all'], queryFn: adminApi.getAllModules })

  // All tables (for Lines Table selector in HEAD_LINES mode)
  const { data: allTables = [] } = useQuery({
    queryKey: ['admin-tables'],
    queryFn: () => client.get('/admin/tables').then(r => r.data),
  })

  // Tables including LINES/backend-only ones — for the Child Collections picker,
  // whose children ARE line-type tables (hidden from the default /tables list).
  const { data: childTables = [] } = useQuery({
    queryKey: ['admin-tables-incl-lines'],
    queryFn: () => client.get('/admin/tables', { params: { include_lines: true } }).then(r => r.data),
  })
  const childTableOptions = childTables
    .filter(t => t.table_code !== (tableCode || tableForm.table_code))
    .map(t => ({ value: t.table_code, label: `${t.display_name} (${t.table_code})` }))
  const MODAL_SIZE_OPTS = [
    { value: 'sm', label: 'Small' }, { value: 'md', label: 'Medium' },
    { value: 'lg', label: 'Large' }, { value: 'xl', label: 'Extra large' }, { value: 'full', label: 'Full width' },
  ]

  // ── Column-editor collections: HEAD + primary line + nested sub-tables + document/tab children ──
  // Built from child_collections so each collection gets its own column tab; falls back to the
  // classic single lines table when child_collections is empty.
  const COLLECTION_TABS = (() => {
    const out: any[] = []
    ;(tableForm.child_collections || []).forEach(ch => {
      if (ch.table) out.push({ code: ch.code || ch.table, tc: ch.table, label: ch.label || ch.table,
        kind: ch.render === 'tab' ? 'Tab' : 'Line grid' })
      ;(ch.sub_tables || []).forEach(st => { if (st.table) out.push({ code: st.code || st.table, tc: st.table,
        label: st.label || st.table, kind: 'Per-line sub-table' }) })
    })
    if (out.length === 0 && tableForm.lines_table_code)
      out.push({ code: 'lines', tc: tableForm.lines_table_code, label: 'Line Columns', kind: 'Line grid' })
    return out
  })()
  // Primary lines table (classic; used for source-column import routing)
  const linesTc = tableForm.lines_table_code || (tableCode !== 'new' ? `${tableCode}_lines` : `${tableForm.table_code}_lines`)
  // Active non-HEAD collection table for the column editor
  const activeChildTc = (COLLECTION_TABS.find(t => t.code === activeColTab) || {}).tc || linesTc
  const { data: linesTableData } = useQuery({
    queryKey: ['admin-table', activeChildTc],
    queryFn: () => adminApi.getTable(activeChildTc),
    enabled: !isNew && tableForm.form_type === 'HEAD_LINES' && tableSaved && activeColTab !== 'HEAD' && !!activeChildTc,
  })
  React.useEffect(() => {
    if (linesTableData?.columns) setLinesColumns((linesTableData.columns as any[]).filter((c: any) => c.column_code !== 'head_id'))
  }, [linesTableData])

  const { data: fieldLibrary = [] } = useQuery({
    queryKey: ['field-library-all'],
    queryFn: () => client.get('/admin/field-library').then(r => r.data),
  })

  const { data: tCodes = [] } = useQuery({
    queryKey: ['t-codes-all'],
    queryFn: () => client.get('/master-crud/t-codes').then(r => r.data),
    staleTime: 120_000,
  })

  const { data: docSeriesList = [] } = useQuery({
    queryKey: ['doc-series'],
    queryFn: () => client.get('/doc-series').then(r => r.data),
    staleTime: 120_000,
  })

  const { data: allSourceTables = [] } = useQuery({
    queryKey: ['source-tables'],
    queryFn: adminApi.getSourceTables,
    staleTime: 30_000,
  })
  // Master list (for the RELATION Levels picker's "Picker Source" column).
  const { data: masterTables = [] } = useQuery({
    queryKey: ['master-tables'],
    queryFn: adminApi.getMasterTables,
    staleTime: 10_000,
    refetchOnWindowFocus: true,
  })

  const moduleFilteredTables = useMemo<any>(() => {
    if (!tableForm.module_code || !allSourceTables.length) return allSourceTables
    const prefix   = `tb_${tableForm.module_code.toLowerCase()}_`
    const exact    = `tb_${tableForm.module_code.toLowerCase()}`
    const filtered = allSourceTables.filter(t =>
      t.table_name.toLowerCase().startsWith(prefix) ||
      t.table_name.toLowerCase() === exact
    )
    return filtered.length > 0 ? filtered : allSourceTables
  }, [allSourceTables, tableForm.module_code])

  // Load base table columns for Form Variant fixed-filter column picker
  const { data: baseTableData } = useQuery({
    queryKey: ['admin-table', tableForm.base_table_code],
    queryFn: () => adminApi.getTable(tableForm.base_table_code),
    enabled: !!tableForm.base_table_code,
  })
  const baseTableColumns = baseTableData?.columns || []

  const commonFields = fieldLibrary.filter(f => f.is_common_field)

  // Load existing table
  const { data: existingTable, isLoading: tableLoading } = useQuery<any>({
    queryKey: ['admin-table', tableCode],
    queryFn: () => adminApi.getTable(tableCode),
    enabled: !isNew,
  })

  // ── Workflow setup (header control) ─────────────────────────────────────────
  const [showWfModal, setShowWfModal] = useState(false)
  const [wfCode, setWfCode]           = useState('')
  const [wfSel, setWfSel]             = useState<any[]>([])   // selected stage codes
  const [wfSaving, setWfSaving]       = useState(false)

  const { data: wfList = [] } = useQuery({
    queryKey: ['wf-list'],
    queryFn:  workflowAdminApi.listWorkflows,
    enabled:  showWfModal,
    staleTime: 60_000,
  })
  const { data: wfStagesAll = [] } = useQuery({
    queryKey: ['wf-stages', wfCode],
    queryFn:  () => workflowAdminApi.getStages(wfCode),
    enabled:  showWfModal && !!wfCode,
    staleTime: 60_000,
  })
  const wfActiveStages = useMemo<any>(() => wfStagesAll.filter(s => s.in_workflow), [wfStagesAll])
  const { data: wfAllRoles = [] } = useQuery({
    queryKey: ['wf-all-roles'],
    queryFn:  workflowAdminApi.listAllRoles,
    enabled:  showWfModal,
    staleTime: 120_000,
  })

  const openWfModal = () => {
    setWfCode(existingTable?.workflow_code || '')
    setWfSel((existingTable?.active_stages || '').split(',').map(s => s.trim()).filter(Boolean))
    setShowWfModal(true)
  }
  const toggleWfStage = (code) =>
    setWfSel(prev => prev.includes(code) ? prev.filter(c => c !== code) : [...prev, code])

  const saveWorkflow = async () => {
    setWfSaving(true)
    try {
      await adminApi.setFormWorkflow(tableCode, { workflow_code: wfCode || null, active_stages: wfSel })
      qc.invalidateQueries({ queryKey: ['admin-table', tableCode] })
      qc.invalidateQueries({ queryKey: ['admin-tables'] })
      toast.success(wfCode ? 'Workflow assigned' : 'Workflow cleared')
      setShowWfModal(false)
    } catch (e) {
      toast.error(e?.response?.data?.detail || 'Failed to save workflow')
    } finally {
      setWfSaving(false)
    }
  }

  useEffect(() => {
    if (existingTable) {
      setTableForm({
        table_code:       existingTable.table_code,
        table_name:       existingTable.table_name,
        display_name:     existingTable.display_name,
        module_code:      existingTable.module_code,
        icon:             existingTable.icon || '',
        workflow_code:    existingTable.workflow_code || '',
        number_prefix:    existingTable.number_prefix || '',
        order_index:      existingTable.order_index || 0,
        form_type:        existingTable.form_type || 'SINGLE',
        form_kind:        (existingTable.form_kind || 'TRANSACTION').toUpperCase(),
        show_document_panel: existingTable.show_document_panel !== false,
        lines_table_code: existingTable.lines_table_code || '',
        link_columns:     existingTable.link_columns || [],
        batch_config:     existingTable.batch_config || {},
        relation_config:  existingTable.relation_config || { levels: [], cascade: true },
        line_entry_mode:  (existingTable.line_entry_mode || 'MODAL').toUpperCase(),
        child_collections: existingTable.child_collections || [],
        base_table_code:  existingTable.base_table_code  || '',
        fixed_filters:    existingTable.fixed_filters    || {},
        is_transaction:   existingTable.is_transaction   || false,
        t_code_id:        existingTable.t_code_id        || '',
        doc_series_id:    existingTable.doc_series_id    || '',
        grid_query_mode:  existingTable.grid_query_mode  || 'STRUCTURED',
        grid_raw_sql:     existingTable.grid_raw_sql     || '',
        grid_empty_state: existingTable.grid_empty_state || 'SHOW_ALL',
        grid_apply_mode:  existingTable.grid_apply_mode  || 'LIVE',
        grid_add_visible: existingTable.grid_add_visible !== false,
        grid_page_size:   existingTable.grid_page_size   || 25,
        grid_insert_mode:   existingTable.grid_insert_mode   || 'SELF',
        grid_insert_target: existingTable.grid_insert_target || '',
        grid_add_position:  existingTable.grid_add_position  || 'HEADER',
        grid_search_label:  existingTable.grid_search_label  ?? 'Search',
        grid_clear_label:   existingTable.grid_clear_label   ?? 'Clear',
        grid_search_color:  existingTable.grid_search_color  || '',
        grid_search_style:  existingTable.grid_search_style  || 'filled',
        grid_display_columns: existingTable.grid_display_columns
          ? JSON.stringify(existingTable.grid_display_columns, null, 2)
          : '',
        source_type:        existingTable.source_type        || 'LIBRARY',
        source_tables:      existingTable.source_tables      || [],
        source_table_links: existingTable.source_table_links || {},
        display_sql:        existingTable.display_sql        || null,
        step_save_mode:     existingTable.step_save_mode     || 'FINAL',
      })
      setColumns(existingTable.columns || [])
      setTableSaved(true)
    }
  }, [existingTable])

  const setT = (k, v) => setTableForm(f => ({ ...f, [k]: v }))

  // ── BATCH_GRID config helpers (edit head/line/section/filter after creation) ──
  const [bgOpen, setBgOpen] = useState(false)
  const _bc: any = tableForm.batch_config || {}
  const _bgCols = (columns || []).filter(c => c.column_code !== 'parent_id')
  const bgIsHead   = (code) => (_bc.head_fields || []).includes(code)
  const bgIsFilter = (code) => (_bc.line_filter_fields || []).includes(code)
  const bgSection  = (code) => (_bc.head_sections || {})[code] || 'Details'
  const setBC = (patch) => setTableForm(f => ({ ...f, batch_config: { ...(f.batch_config || {}), ...patch } }))
  // ── HEAD_LINES child collections (multi-child + nested sub-tables) ──────────
  const _children = tableForm.child_collections || []
  const setChildren = (arr) => setTableForm(f => ({ ...f, child_collections: arr }))
  const addChild = () => setChildren([..._children, { code: '', table: '', link_column: 'head_id', render: 'inline_grid', label: '', add_label: '+ Add Row', is_document_collection: false, sub_tables: [] }])
  const updateChild = (i, patch) => setChildren(_children.map((c, ci) => ci === i ? { ...c, ...patch } : c))
  const removeChild = (i) => setChildren(_children.filter((_, ci) => ci !== i))
  const addSub = (i) => updateChild(i, { sub_tables: [...(_children[i].sub_tables || []), { code: '', table: '', link_column: 'head_id', render: 'modal_subgrid', label: '', add_label: '+ Add Row' }] })
  const updateSub = (i, si, patch) => updateChild(i, { sub_tables: (_children[i].sub_tables || []).map((s, x) => x === si ? { ...s, ...patch } : s) })
  const removeSub = (i, si) => updateChild(i, { sub_tables: (_children[i].sub_tables || []).filter((_, x) => x !== si) })
  const _ls = _bc.line_source || {}
  const setLS = (patch) => setBC({ line_source: { ...(_bc.line_source || {}), ...patch } })
  const _lsType: 'FORM' | 'TABLE' = (_ls.source_type || 'FORM').toUpperCase() === 'TABLE' ? 'TABLE' : 'FORM'
  // Load source-form columns (for column-picker dropdowns on Match & Seed).
  const { data: _lsSourceFormData } = useQuery({
    queryKey: ['ls-source-form', _ls.source_form],
    queryFn: () => adminApi.getTable(_ls.source_form),
    enabled: _lsType === 'FORM' && !!_ls.source_form,
    staleTime: 60_000,
  })
  const _lsSourceCols: { value: string; label: string; hint?: string }[] = React.useMemo(() => {
    if (_lsType === 'FORM') {
      const cols = (_lsSourceFormData?.columns || []) as any[]
      return cols
        .filter(c => c.column_code && c.column_code !== 'parent_id')
        .map(c => ({ value: c.column_code, label: c.column_label || c.column_code, hint: c.column_code }))
    }
    // TABLE
    const t = (allSourceTables || []).find((x: any) => x.table_name === _ls.source_table)
    return ((t?.columns || []) as any[]).map((c: any) => {
      const code = typeof c === 'string' ? c : (c.name || c.column_name || c.column_code)
      const label = typeof c === 'string' ? c : (c.label || c.column_label || code)
      return { value: code, label, hint: code }
    }).filter(o => !!o.value)
  }, [_lsType, _lsSourceFormData, allSourceTables, _ls.source_table])
  const _lsMatch: { head_field?: string; source_col?: string }[] = Array.isArray(_ls.match) ? _ls.match : []
  const _lsSeed: { source_col?: string; target_col?: string }[] = Array.isArray(_ls.seed_columns)
    ? _ls.seed_columns
    : Object.entries((_ls.seed_columns || {}) as Record<string, string>).map(([sc, tc]) => ({ source_col: sc, target_col: tc }))
  const setLsMatch = (arr: any[]) => setLS({ match: arr })
  // Persist seed as {source_col: target_col} object (backend contract), but edit as array in UI.
  const setLsSeed = (arr: any[]) => {
    const obj: Record<string, string> = {}
    for (const r of arr) {
      if (r?.source_col && r?.target_col) obj[r.source_col] = r.target_col
    }
    setLS({ seed_columns: obj })
  }
  const bgSetRole = (code, toHead) => {
    const heads = _bgCols.filter(c => (c.column_code === code ? toHead : bgIsHead(c.column_code))).map(c => c.column_code)
    const linesx = _bgCols.filter(c => !heads.includes(c.column_code)).map(c => c.column_code)
    setBC({ head_fields: heads, line_fields: linesx })
  }
  const bgToggleFilter = (code) => {
    const s = new Set(_bc.line_filter_fields || [])
    const nowOn = !s.has(code)
    nowOn ? s.add(code) : s.delete(code)
    // A HEAD column used as a line filter must also be link-copied onto lines
    let link = new Set(tableForm.link_columns || [])
    if (nowOn && bgIsHead(code)) link.add(code)
    setTableForm(f => ({ ...f, batch_config: { ...(f.batch_config || {}), line_filter_fields: [...s] }, link_columns: [...link] }))
  }
  const bgSetSection = (code, val) => setBC({ head_sections: { ...(_bc.head_sections || {}), [code]: val } })
  // ── Line grid columns (which line columns show in the lines table, and their order) ──
  const _bgGrid = _bc.line_grid_fields || []
  const bgInGrid = (code) => _bgGrid.includes(code)
  const bgToggleGrid = (code) => {
    const on = _bgGrid.includes(code)
    setBC({ line_grid_fields: on ? _bgGrid.filter(c => c !== code) : [..._bgGrid, code] })
  }
  const bgMoveGrid = (code, dir) => {
    const arr = [..._bgGrid]
    const i = arr.indexOf(code)
    const j = i + dir
    if (i < 0 || j < 0 || j >= arr.length) return
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
    setBC({ line_grid_fields: arr })
  }
  const _bgLineCols = _bgCols.filter(c => !bgIsHead(c.column_code))

  // Save/create table
  const tableMutation = useMutation({
    mutationFn: (data: any) => isNew ? adminApi.createTable(data) : adminApi.updateTable(tableCode, data),
    onSuccess: async (saved) => {
      setTableSaved(true)
      qc.invalidateQueries({ queryKey: ['admin-tables'] })
      if (isNew) {
        // Import columns pre-selected in the New Form wizard,
        // routing HEAD-table cols to HEAD and LINES-table cols to the _lines sub-table.
        const colsToImport    = presetData?._cols_to_import || []
        const headSourceTable = (tableForm.source_tables || [])[0]
        const linesCode       = tableForm.form_type === 'HEAD_LINES'
          ? `${saved.table_code}_lines`
          : null
        for (const col of colsToImport) {
          const targetTc = (linesCode && col.table_name !== headSourceTable)
            ? linesCode
            : saved.table_code
          const isLines = targetTc === linesCode
          try {
            const newCol = await adminApi.addColumn(targetTc, {
              column_code:  col.column_name,
              column_label: col.column_name.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' '),
              data_type:    col.data_type,
              source_table: col.table_name,
              is_required:  col.is_nullable === false,
            })
            if (isLines) setLinesColumns(prev => [...prev, newCol])
            else         setColumns(prev => [...prev, newCol])
          } catch (e) { toast.error(`Import failed for ${col.column_name}: ${e?.response?.data?.detail || e?.message || 'error'}`) }
        }
        navigate(`/admin/table-designer/${saved.table_code}`, {
          replace: true,
          state: { preset_data: { _cols_to_import: colsToImport } },
        })
        toast.success('Form created successfully')
      } else {
        toast.success('Form updated successfully')
      }
    },
    onError: (err: any) => toast.error(err.response?.data?.detail || 'Save failed'),
  })

  const handleSaveTable = () => {
    if (!tableForm.table_code) return alert('Table code is required')
    if (!tableForm.display_name) return alert('Display name is required')
    if (!tableForm.module_code) return alert('Module is required')
    // MASTER kind: enforce master_ naming — for TABLE source the picker returns
    // a physical table name that must already be master_-prefixed; for LIBRARY
    // source the generator emits master_<code> automatically (see engine.py).
    if ((tableForm.form_kind || 'TRANSACTION').toUpperCase() === 'MASTER'
        && (tableForm.source_type || 'LIBRARY').toUpperCase() === 'TABLE') {
      const bad = (tableForm.source_tables || []).find(s => !String(s).toLowerCase().startsWith('master_'))
      if (bad) return alert(`Master kind requires master_-prefixed tables. "${bad}" does not — create/rename it in DB Designer first.`)
      if (!(tableForm.source_tables || []).length) return alert('Master kind requires at least one source table.')
    }
    let displayCols = null
    if (tableForm.grid_display_columns && tableForm.grid_display_columns.trim()) {
      try { displayCols = JSON.parse(tableForm.grid_display_columns) }
      catch { return alert('Display Columns must be valid JSON, e.g. [{"key":"col1","label":"Col 1"}]') }
    }
    // Auto-derive the primary line table from the first inline-grid collection (HEAD_LINES)
    const _firstLine = (tableForm.child_collections || []).find(c => (c.render || 'inline_grid') !== 'tab' && c.table)
    const _linesTableCode = tableForm.form_type === 'HEAD_LINES'
      ? (_firstLine ? _firstLine.table : (tableForm.lines_table_code || null))
      : tableForm.lines_table_code
    tableMutation.mutate({
      ...tableForm,
      lines_table_code: _linesTableCode,
      t_code_id:    tableForm.t_code_id    ? Number(tableForm.t_code_id)    : null,
      doc_series_id: tableForm.doc_series_id ? Number(tableForm.doc_series_id) : null,
      grid_display_columns: displayCols,
      grid_search_label: tableForm.grid_search_label || null,
      grid_clear_label:  tableForm.grid_clear_label  || null,
      grid_search_color: tableForm.grid_search_color || null,
      grid_search_style: tableForm.grid_search_style || null,
    })
  }

  // Column operations — tab-aware (HEAD columns vs the active collection's columns)
  const headTc = tableCode !== 'new' ? tableCode : tableForm.table_code
  const tc = activeColTab !== 'HEAD' ? activeChildTc : headTc
  const activeColumns = activeColTab !== 'HEAD' ? linesColumns : columns

  const applyToActive = (fn) => {
    if (activeColTab !== 'HEAD') setLinesColumns(fn)
    else setColumns(fn)
  }

  const colAddMutation = useMutation({
    mutationFn: (data: any) => adminApi.addColumn(tc, data),
    onSuccess: (col) => {
      applyToActive(c => [...c, col])
      setEditingCol(null)
    },
    onError: (err: any) => alert(err.response?.data?.detail || 'Failed to add column'),
  })

  const colUpdateMutation = useMutation({
    mutationFn: ({ id, data }: any) => adminApi.updateColumn(tc, id, data),
    onSuccess: (col) => {
      applyToActive(c => c.map(x => x.id === col.id ? col : x))
      setEditingCol(null)
    },
    onError: (err: any) => alert(err.response?.data?.detail || 'Failed to update column'),
  })

  const colDeleteMutation = useMutation({
    mutationFn: (id: any) => adminApi.deleteColumn(tc, id),
    onSuccess: (_, id) => applyToActive(c => c.filter(x => x.id !== id)),
  })

  const handleImportCols = async (tableName, tableColumns, selColNames, tableIndex = 0) => {
    if (!tableSaved || !selColNames.length) return
    setImportingFrom(tableName)
    const isLines = tableForm.form_type === 'HEAD_LINES' && tableIndex > 0
    const targetTc = isLines ? linesTc : headTc
    try {
      const existingCodes = new Set((isLines ? linesColumns : columns).map(c => c.column_code))
      const toImport = tableColumns.filter(c =>
        selColNames.includes(c.column_name) && !existingCodes.has(c.column_name)
      )
      for (const col of toImport) {
        const newCol = await adminApi.addColumn(targetTc, {
          column_code:  col.column_name,
          column_label: col.column_name.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' '),
          data_type:    col.data_type,
          source_table: tableName,
          is_required:  col.is_nullable === false,
        })
        if (isLines) setLinesColumns(prev => [...prev, newCol])
        else         setColumns(prev => [...prev, newCol])
      }
      setSrcColSel(prev => ({ ...prev, [tableName]: [] }))
      toast.success(`${toImport.length} column${toImport.length !== 1 ? 's' : ''} imported from ${tableName}`)
    } catch (err) {
      toast.error(`Import failed: ${err?.message || 'Unknown error'}`)
    } finally {
      setImportingFrom(null)
    }
  }

  const handleColSave = (data) => {
    if (editingCol && editingCol !== false) {
      colUpdateMutation.mutate({ id: editingCol.id, data })
    } else {
      colAddMutation.mutate(data)
    }
  }

  // Bulk add from library — add sequentially to the active tab's table
  const handleBulkAddFromLibrary = async (libraryFields) => {
    const added: any[] = []
    const maxExistingIdx = activeColumns.reduce((m, c) => Math.max(m, c.order_index ?? 0), -1)
    for (const f of libraryFields) {
      try {
        const col = await adminApi.addColumn(tc, {
          column_code:    f.field_code,
          column_label:   f.field_label,
          data_type:      f.data_type,
          ref_type:       f.ref_type  || null,
          ref_target:     f.ref_target || null,
          is_required:    f.is_required,
          show_in_list:   f.show_in_list,
          show_in_form:   true,
          help_text:      f.help_text || '',
          section_name:   'Details',
          order_index:    maxExistingIdx + 10 + added.length * 10,
        })
        added.push(col)
      } catch (err) {
        console.error(`Failed to add ${f.field_code}:`, err)
      }
    }
    if (added.length > 0) applyToActive(c => [...c, ...added])
  }

  const moveCol = async (idx, dir) => {
    const arr = [...activeColumns]
    const swap = idx + dir
    if (swap < 0 || swap >= arr.length) return
    ;[arr[idx], arr[swap]] = [arr[swap], arr[idx]]
    // Reassign contiguous order_index and persist
    const updated = arr.map((col, i) => ({ ...col, order_index: i * 10 }))
    applyToActive(() => updated)
    try {
      await Promise.all(updated.map(col => adminApi.updateColumn(tc, col.id, { ...col })))
    } catch (err) {
      console.error('Failed to persist column order:', err)
    }
  }

  // Preview SQL
  const handlePreviewSql = async () => {
    if (!tc) return alert('Save the table first')
    const res = await adminApi.previewSql(tc)
    setSqlPreview(res.sql)
    setShowSqlPreview(true)
  }

  // Generate
  const handleGenerate = async () => {
    if (!tc) return alert('Save the table first')
    if (columns.length === 0 && !tableForm.base_table_code) return alert('Add at least one column before generating (or configure this as a Form Variant using a base form)')
    setGenerating(true)
    try {
      const res = await adminApi.generate(tc)
      setGenResult(res)
      qc.invalidateQueries({ queryKey: ['admin-tables'] })
    } catch (err) {
      alert(err.response?.data?.detail || 'Generation failed')
    } finally {
      setGenerating(false)
    }
  }

  const REF_BADGE = { MASTER: 'bg-blue-50 text-blue-600', FORM: 'bg-purple-50 text-purple-600', STATIC: 'bg-slate-100 text-slate-600' }

  return (
    <div className="p-6 flex gap-5 items-start">
      <div className="flex-1 min-w-0 max-w-4xl">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate('/admin/table-designer')} className="text-slate-500 hover:text-slate-700">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h1 className="text-xl font-bold text-slate-900">
            {isNew ? 'New Form' : tableForm.display_name || tableCode}
          </h1>
          {existingTable?.is_generated && (
            <span className="inline-flex items-center gap-1 text-xs text-green-700 bg-green-50 px-2 py-0.5 rounded-full">
              <CheckCircle className="h-3 w-3" /> Generated
            </span>
          )}
          {tableForm.source_type === 'TABLE' && (
            <span className="inline-flex items-center gap-1 text-xs text-purple-700 bg-purple-50 px-2 py-0.5 rounded-full border border-purple-200">
              <Layers className="h-3 w-3" /> Table Source
            </span>
          )}
        </div>
        <div className="flex gap-2">
          <button onClick={handlePreviewSql} className="btn-secondary flex items-center gap-1.5">
            <Eye className="h-4 w-4" /> Preview SQL
          </button>
          {!isNew && (
            <button
              onClick={openWfModal}
              className="bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 px-3 py-2 rounded-lg text-sm font-medium flex items-center gap-1.5 transition-colors"
              title="Assign workflow & stages"
            >
              <GitBranch className="h-4 w-4" /> Workflow
              {existingTable?.workflow_code && (
                <span className="text-[10px] font-mono bg-purple-100 text-purple-700 px-1.5 py-0.5 rounded-full">
                  {existingTable.workflow_code}
                </span>
              )}
            </button>
          )}
          {!isNew && tableSaved && (
            <button
              onClick={() => navigate(`/admin/table-designer/${tableCode}/builder`)}
              className="bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 px-3 py-2 rounded-lg text-sm font-medium flex items-center gap-1.5 transition-colors"
            >
              <Layout className="h-4 w-4" /> Form Builder
            </button>
          )}
          <button
            onClick={handleGenerate}
            disabled={generating}
            className="bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-1.5 disabled:opacity-50"
          >
            {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}
            Generate
          </button>
        </div>
      </div>

      {/* Quick Setup hint banner */}
      {isNew && presetData && (
        <div className="mb-4 flex items-start gap-3 px-4 py-3 bg-violet-50 border border-violet-200 rounded-lg text-sm">
          <span className="text-violet-600 text-base flex-shrink-0">✨</span>
          <div>
            <p className="font-semibold text-violet-800">Quick Setup — Form details pre-filled</p>
            <p className="text-violet-700 text-xs mt-0.5">
              Form Code <span className="font-mono font-bold">{presetData.table_code}</span> and Form Type <span className="font-bold">{presetData.form_type}</span> are locked.
              Add columns below, then click <strong>Save</strong>.
            </p>
          </div>
        </div>
      )}

      {/* Copy Variant hint banner */}
      {isNew && copyFrom && (
        <div className="mb-4 flex items-start gap-3 px-4 py-3 bg-indigo-50 border border-indigo-200 rounded-lg text-sm">
          <span className="text-indigo-600 text-base flex-shrink-0">⚡</span>
          <div>
            <p className="font-semibold text-indigo-800">Copying a Form Variant</p>
            <p className="text-indigo-700 text-xs mt-0.5">
              Base form <span className="font-mono font-bold">{copyFrom.base_table_code}</span> is pre-selected.
              Fill in a unique <strong>Form Code</strong> and <strong>Display Name</strong>,
              then update the <strong>Fixed Column Value</strong> below to your new value.
            </p>
          </div>
        </div>
      )}

      {/* Gen result */}
      {genResult && (
        <div className="mb-4 p-4 bg-green-50 border border-green-200 rounded-lg">
          <p className="text-sm font-semibold text-green-800 mb-2">✅ Generation complete</p>
          <ul className="text-xs text-green-700 space-y-0.5">
            {genResult.files?.map((f, i) => <li key={i}>• {f}</li>)}
          </ul>
          <button onClick={() => setGenResult(null)} className="mt-2 text-xs text-green-600 underline">Dismiss</button>
        </div>
      )}

      {/* Form Definition */}
      <div className="card p-5 mb-5">
        <button
          type="button"
          onClick={() => !isNew && setMetaOpen(o => !o)}
          className={`w-full flex items-center justify-between ${!isNew ? 'cursor-pointer group' : 'cursor-default'} ${metaOpen ? 'mb-4' : 'mb-0'}`}
        >
          <h2 className="text-sm font-semibold text-slate-700 group-hover:text-slate-900 transition-colors">Form Definition</h2>
          {!isNew && (
            <div className="flex items-center gap-2 text-slate-400">
              <span className="text-xs text-slate-400 truncate max-w-[220px]">{tableForm.display_name || tableForm.table_code}</span>
              {metaOpen
                ? <ChevronDown className="h-4 w-4 flex-shrink-0" />
                : <ChevronRight className="h-4 w-4 flex-shrink-0" />
              }
            </div>
          )}
        </button>

        {(isNew || metaOpen) && (<>
        {/* Sections use flex order-* so the visual flow is: Basics → Type → Layout →
            Source → Transaction → Variant, without moving the large JSX blocks. */}
        <div className="flex flex-col">

        {/* Form Kind selector — Master vs Transaction vs Report drives sidebar grouping and naming conventions */}
        <div className="order-2 mb-4 p-4 rounded-lg border bg-slate-50 border-slate-200">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <LayoutGrid className="h-4 w-4 text-indigo-500 flex-shrink-0" />
              <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider">Kind {isNew && <span className="text-red-500">*</span>}</h3>
              <span className="text-[10px] text-slate-400 normal-case">— business role (Masters / Transactions / Reports)</span>
            </div>
            {!isNew && (
              <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-full">🔒 Locked after creation</span>
            )}
          </div>
          <div className="grid grid-cols-3 gap-3">
            {[
              { val: 'MASTER',      emoji: '📚', label: 'Master',      desc: 'Reference data (user-managed lookups). Table must start with master_.' },
              { val: 'TRANSACTION', emoji: '💼', label: 'Transaction', desc: 'Business records that flow through workflow (form_ tables).' },
              { val: 'REPORT',      emoji: '📈', label: 'Report',      desc: 'Read-only view over existing data — no writes.' },
            ].map((opt: any) => {
              const active = (tableForm.form_kind || 'TRANSACTION').toUpperCase() === opt.val
              const locked = !isNew
              return (
                <button
                  key={opt.val}
                  type="button"
                  onClick={() => {
                    if (locked) return
                    setT('form_kind', opt.val)
                    // Masters typically don't need document attachments — untick by default.
                    // Admins can turn it back on via the checkbox below.
                    if (opt.val === 'MASTER') setT('show_document_panel', false)
                    else if (opt.val === 'TRANSACTION') setT('show_document_panel', true)
                  }}
                  disabled={locked}
                  className={`relative flex flex-col items-center gap-2 px-2 py-4 rounded-2xl border-2 text-center transition-all ${
                    active
                      ? 'border-indigo-400 bg-indigo-50/60 shadow-sm'
                      : locked
                      ? 'border-slate-200 bg-white opacity-40 cursor-not-allowed'
                      : 'border-slate-200 bg-white hover:border-indigo-200 hover:shadow-sm'
                  }`}
                >
                  {active && (
                    <div className="absolute top-2 right-2 w-4 h-4 rounded-full bg-indigo-400 flex items-center justify-center">
                      <Check className="h-2.5 w-2.5 text-white" />
                    </div>
                  )}
                  <span className="text-3xl leading-none">{opt.emoji}</span>
                  <div>
                    <p className={`text-[11px] font-bold leading-snug ${active ? 'text-slate-900' : 'text-slate-700'}`}>{opt.label}</p>
                    <p className="text-[10px] text-slate-500 leading-snug mt-0.5">{opt.desc}</p>
                  </div>
                </button>
              )
            })}
          </div>
          {/* Document panel toggle — defaults per Kind (off for MASTER, on for TRANSACTION),
              but the admin can override per form. */}
          <label className="mt-3 flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={tableForm.show_document_panel !== false}
              onChange={e => setT('show_document_panel', e.target.checked)}
              className="h-4 w-4 accent-indigo-500"
            />
            <span>Show <strong className="font-semibold">Document Requirements</strong> panel on the form</span>
            <span className="text-[10px] text-slate-400">— tick this on a master only if it actually needs documents</span>
          </label>
        </div>

        {/* Form Type selector */}
        <div className="order-3 mb-4 p-4 rounded-lg border bg-slate-50 border-slate-200">
          <div className={`flex items-center justify-between ${formTypeOpen ? 'mb-3' : ''}`}>
            <button type="button" onClick={() => setFormTypeOpen(o => !o)} className="flex items-center gap-2 text-left min-w-0">
              <ChevronRight className={`h-3.5 w-3.5 text-amber-500 flex-shrink-0 transition-transform ${formTypeOpen ? 'rotate-90' : ''}`} />
              <LayoutGrid className="h-4 w-4 text-amber-500 flex-shrink-0" />
              <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider">Form Type {isNew && <span className="text-red-500">*</span>}</h3>
              {/* Collapsed: show the selected type on the bar */}
              {!formTypeOpen && (() => {
                const sel = FORM_TYPES.find(o => o.val === tableForm.form_type)
                return (
                  <span className="ml-2 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 truncate">
                    <span>{sel?.emoji}</span>{sel?.label || tableForm.form_type || '— none —'}
                  </span>
                )
              })()}
            </button>
            {(!isNew || !!presetData) && (
              <span className="flex items-center gap-1 text-[10px] font-semibold text-slate-400 uppercase tracking-wide bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-full flex-shrink-0">
                🔒 Locked after creation
              </span>
            )}
          </div>
          {formTypeOpen && (<>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {FORM_TYPES.map(opt => {
              const active  = tableForm.form_type === opt.val
              const locked  = !isNew || !!presetData
              return (
                <button
                  key={opt.val}
                  type="button"
                  onClick={() => !locked && setT('form_type', opt.val)}
                  disabled={locked}
                  className={`relative flex flex-col items-center gap-2 px-2 py-4 rounded-2xl border-2 text-center transition-all ${
                    active
                      ? 'border-amber-400 bg-amber-50/60 shadow-sm'
                      : locked
                      ? 'border-slate-200 bg-white opacity-40 cursor-not-allowed'
                      : 'border-slate-200 bg-white hover:border-amber-200 hover:shadow-sm'
                  }`}
                >
                  {active && (
                    <div className="absolute top-2 right-2 w-4 h-4 rounded-full bg-amber-400 flex items-center justify-center">
                      <Check className="h-2.5 w-2.5 text-white" />
                    </div>
                  )}
                  <span className="text-3xl leading-none">{opt.emoji}</span>
                  <div>
                    <p className={`text-[11px] font-bold leading-snug ${active ? 'text-slate-900' : 'text-slate-700'}`}>{opt.label}</p>
                    <p className="text-[10px] text-slate-400 mt-0.5 leading-relaxed">{opt.desc}</p>
                  </div>
                </button>
              )
            })}
          </div>
          {(!isNew || !!presetData) && (
            <p className="text-xs text-slate-400 mt-2">
              Form type cannot be changed after creation — re-generate the form to apply a new layout.
            </p>
          )}
          </>)}
        </div>
        {/* ── end Form Type card ── */}

        {/* Primary line is defined through Collections (first line-grid) — no separate picker.
            lines_table_code is auto-derived on save. */}

        {/* ── Layout & Collections — configuration for the selected form type ── */}
        {(tableForm.form_type === 'WIZARD' || tableForm.form_type === 'TABBED' ||
          tableForm.form_type === 'HEAD_LINES' || tableForm.form_type === 'FILTER_GRID') && (
          <div className="order-4 mb-4 p-4 rounded-lg border bg-white border-slate-200">
            <div className="flex items-center gap-2 mb-3">
              <Layers className="h-4 w-4 text-indigo-500" />
              <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider">Layout &amp; Collections</h3>
            </div>

            {/* Steps / Tabs Manager — WIZARD/TABBED */}
            {(tableForm.form_type === 'WIZARD' || tableForm.form_type === 'TABBED') && tableSaved && (
              <div className="text-xs text-indigo-500 bg-indigo-50 border border-indigo-200 rounded-lg px-3 py-2">
                Manage wizard steps in the <strong>Form Builder</strong> (click the Layout button above).
              </div>
            )}

            {/* Step Save Mode — WIZARD/TABBED only */}
            {(tableForm.form_type === 'WIZARD' || tableForm.form_type === 'TABBED') && (
              <div className="mt-4">
                <label className="label">
                  {tableForm.form_type === 'WIZARD' ? 'Step' : 'Tab'} Save Mode
                </label>
                <select
                  className="input"
                  value={tableForm.step_save_mode || 'FINAL'}
                  onChange={e => setT('step_save_mode', e.target.value)}
                >
                  <option value="FINAL">Save on final Save button only</option>
                  <option value="STEP">Save on each {tableForm.form_type === 'WIZARD' ? 'step Next click' : 'tab (Save & Next Tab button)'}</option>
                </select>
                <p className="text-xs text-slate-400 mt-1">
                  {tableForm.step_save_mode === 'STEP'
                    ? tableForm.form_type === 'WIZARD'
                      ? 'Each "Next" click saves the current step\'s data immediately.'
                      : 'Each tab shows a "Save & Next Tab" button. Final tab shows "Save All".'
                    : 'All data is held in memory and saved in one shot on the final Save button.'}
                </p>
              </div>
            )}

            {/* ── Collections (line items, sub-tables, document tabs) ───── */}
            {tableForm.form_type === 'HEAD_LINES' && (
              <div className="flex items-center justify-between gap-3">
                <div>
                  <label className="label !mb-0">Collections</label>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Line items, per-line sub-tables and document tabs. Edit each collection's fields in its own <strong>column tab</strong> below.
                  </p>
                  <div className="flex flex-wrap gap-2 mt-3">
                    {_children.length === 0 ? (
                      <span className="text-xs text-slate-400 italic">Using the default single line-items grid. Click “Manage Collections” to add a Documents tab or per-line sub-tables.</span>
                    ) : _children.map((ch, i) => (
                      <span key={i} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-medium">
                        <span className="text-slate-400">{ch.render === 'tab' ? 'Tab' : 'Grid'}</span>
                        {ch.label || ch.table || 'Untitled'}
                        {(ch.sub_tables || []).length > 0 && <span className="text-slate-400">· {(ch.sub_tables || []).length} sub-table</span>}
                      </span>
                    ))}
                  </div>
                </div>
                <button type="button" onClick={() => setShowCollectionsModal(true)}
                  className="flex items-center gap-1.5 px-3 py-2 text-sm font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 whitespace-nowrap">
                  <SlidersHorizontal className="h-4 w-4" /> Manage Collections
                </button>
              </div>
            )}

            {/* Line Entry Mode — applies to line-having forms (HEAD_LINES + BATCH_GRID renders its own in the batch block below) */}
            {tableForm.form_type === 'HEAD_LINES' && (
              <div>
                <label className="label">Line Entry Mode</label>
                <SearchableSelect
                  value={tableForm.line_entry_mode || 'MODAL'}
                  onChange={v => setT('line_entry_mode', v)}
                  options={[
                    { value: 'MODAL',  label: 'Modal dialog (default) — full form validation' },
                    { value: 'INLINE', label: 'Inline row — add + type directly in the grid' },
                  ]}
                  searchable={false}
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  INLINE appends a blank editable row to each collection's grid; save on Enter or click the row's ✓. MODAL opens the existing dialog with full validation.
                </p>
              </div>
            )}

            {/* ── Filter Grid — open settings popup ────────────────────── */}
            {tableForm.form_type === 'FILTER_GRID' && (
              <button type="button" onClick={() => setShowGridSettings(true)}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl border-2 border-pink-300 bg-pink-50 text-pink-700 text-sm font-semibold hover:bg-pink-100 transition-colors w-full">
                <SlidersHorizontal className="h-4 w-4" />
                Filter Grid Settings
                <span className="ml-auto text-xs font-normal text-pink-500">
                  {tableForm.grid_query_mode} · {tableForm.grid_apply_mode} · {tableForm.grid_page_size} rows/page
                </span>
              </button>
            )}
          </div>
        )}

        {/* ── Filter Grid Settings Modal ───────────────────────────────────── */}
        {showCollectionsModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40" onClick={() => setShowCollectionsModal(false)}>
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden" onClick={e => e.stopPropagation()}>
              <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-gradient-to-r from-indigo-600 to-violet-500">
                <div className="flex items-center gap-2.5">
                  <SlidersHorizontal className="h-5 w-5 text-white" />
                  <div>
                    <h3 className="text-base font-semibold text-white">Manage Collections</h3>
                    <p className="text-xs text-white/70">Line items, per-line sub-tables and document tabs for this form</p>
                  </div>
                </div>
                <button onClick={() => setShowCollectionsModal(false)} className="p-1.5 rounded-lg text-white/80 hover:bg-white/20 transition-colors">✕</button>
              </div>
              <div className="px-6 py-5 overflow-y-auto flex-1 space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs text-slate-500">
                    Each collection points to a registered table linked to this form via a <code className="bg-slate-100 px-1 rounded">head_id</code> column.
                    After adding, edit its fields in the matching <strong>column tab</strong>.
                  </p>
                  <button type="button" onClick={addChild}
                    className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 whitespace-nowrap">
                    <Plus className="h-3.5 w-3.5" /> Add Collection
                  </button>
                </div>
                {_children.length === 0 ? (
                  <p className="text-sm text-slate-400 italic py-6 text-center border border-dashed border-slate-200 rounded-xl">
                    No collections yet. This form uses the single Lines Table. Add a collection for a Documents tab or per-line sub-tables.
                  </p>
                ) : _children.map((ch, i) => (
                  <div key={i} className="rounded-xl border border-slate-200 bg-slate-50/50 p-4">
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                      <div>
                        <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">Table {ch.table === tableForm.lines_table_code && <span className="text-indigo-500 normal-case">· primary line (locked)</span>}</label>
                        {ch.table === tableForm.lines_table_code ? (
                          <input className="input !py-1.5 !text-sm bg-slate-100 text-slate-500" value={ch.table} disabled readOnly />
                        ) : (
                          <SearchableSelect value={ch.table} onChange={v => updateChild(i, { table: v, code: ch.code || v })} options={childTableOptions} placeholder="— Select table —" />
                        )}
                      </div>
                      <div>
                        <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">Show as</label>
                        <SearchableSelect value={ch.render || 'inline_grid'} onChange={v => updateChild(i, { render: v })}
                          options={[{ value: 'inline_grid', label: 'Inline grid' }, { value: 'tab', label: 'Own tab' }]} searchable={false} />
                      </div>
                      <div>
                        <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">Label</label>
                        <input className="input !py-1.5 !text-sm" value={ch.label} onChange={e => updateChild(i, { label: e.target.value })} placeholder="e.g. Bill Line Items" />
                      </div>
                      <div>
                        <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">Add-button label</label>
                        <input className="input !py-1.5 !text-sm" value={ch.add_label} onChange={e => updateChild(i, { add_label: e.target.value })} placeholder="+ Add Row" />
                      </div>
                      <div>
                        <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">Link column</label>
                        <input className="input !py-1.5 !text-sm" value={ch.link_column} onChange={e => updateChild(i, { link_column: e.target.value })} placeholder="head_id" />
                      </div>
                      <div>
                        <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">Modal size</label>
                        <SearchableSelect value={ch.modal_size || 'lg'} onChange={v => updateChild(i, { modal_size: v })} options={MODAL_SIZE_OPTS} searchable={false} />
                      </div>
                      <label className="flex items-center gap-1.5 text-xs text-slate-600 mt-6">
                        <input type="checkbox" checked={!!ch.is_document_collection} onChange={e => updateChild(i, { is_document_collection: e.target.checked })} />
                        Document collection
                      </label>
                      <div className="md:col-span-2 flex items-end justify-end">
                        <button type="button" onClick={() => removeChild(i)} className="text-xs text-red-500 hover:text-red-700 flex items-center gap-1">
                          <Trash2 className="h-3.5 w-3.5" /> Remove collection
                        </button>
                      </div>
                    </div>
                    <div className="mt-3 pl-3 border-l-2 border-indigo-200">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">Per-line sub-tables (modal grid)</span>
                        <button type="button" onClick={() => addSub(i)} className="text-[11px] text-indigo-600 hover:text-indigo-800 flex items-center gap-1"><Plus className="h-3 w-3" /> Add sub-table</button>
                      </div>
                      {(ch.sub_tables || []).map((st, si) => (
                        <div key={si} className="grid grid-cols-2 md:grid-cols-4 gap-2 mt-2">
                          <SearchableSelect value={st.table} onChange={v => updateSub(i, si, { table: v, code: st.code || v })} options={childTableOptions} placeholder="— Sub-table —" />
                          <input className="input !py-1 !text-xs" value={st.label} onChange={e => updateSub(i, si, { label: e.target.value })} placeholder="Label (e.g. Deduction & Tax)" />
                          <input className="input !py-1 !text-xs" value={st.add_label} onChange={e => updateSub(i, si, { add_label: e.target.value })} placeholder="+ Add Row" />
                          <div className="flex items-center gap-2">
                            <input className="input !py-1 !text-xs flex-1" value={st.link_column} onChange={e => updateSub(i, si, { link_column: e.target.value })} placeholder="head_id" />
                            <button type="button" onClick={() => removeSub(i, si)} className="text-red-400 hover:text-red-600"><Trash2 className="h-3.5 w-3.5" /></button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <div className="px-6 py-3 border-t border-slate-100 flex justify-end">
                <button onClick={() => setShowCollectionsModal(false)} className="btn-primary">Done</button>
              </div>
            </div>
          </div>
        )}

        {showGridSettings && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40" onClick={() => setShowGridSettings(false)}>
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden" onClick={e => e.stopPropagation()}>
              {/* Header */}
              <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-gradient-to-r from-pink-600 to-rose-500">
                <div className="flex items-center gap-2.5">
                  <SlidersHorizontal className="h-5 w-5 text-white" />
                  <h3 className="text-base font-semibold text-white">Filter Grid Settings</h3>
                </div>
                <button onClick={() => setShowGridSettings(false)} className="p-1.5 rounded-lg text-white/80 hover:bg-white/20 transition-colors">
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Body — scrollable */}
              <div className="flex-1 overflow-y-auto p-6 space-y-5">

                {/* ── Core grid config ── */}
                <div>
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">Data &amp; Display</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="label">Query Mode</label>
                      <select className="input" value={tableForm.grid_query_mode} onChange={e => setT('grid_query_mode', e.target.value)}>
                        <option value="STRUCTURED">Structured — filter the base table</option>
                        <option value="RAW_SQL">Raw SQL — custom SELECT query</option>
                      </select>
                    </div>
                    <div>
                      <label className="label">Rows per page</label>
                      <input type="number" min="5" max="200" className="input" value={tableForm.grid_page_size}
                        onChange={e => setT('grid_page_size', Number(e.target.value) || 25)} />
                    </div>
                    <div>
                      <label className="label">Empty State</label>
                      <select className="input" value={tableForm.grid_empty_state} onChange={e => setT('grid_empty_state', e.target.value)}>
                        <option value="SHOW_ALL">Show all records on load</option>
                        <option value="BLANK">Blank until a filter is set</option>
                        <option value="PROMPT">Prompt to search first</option>
                      </select>
                    </div>
                    <div>
                      <label className="label">Filter Apply Mode</label>
                      <select className="input" value={tableForm.grid_apply_mode} onChange={e => setT('grid_apply_mode', e.target.value)}>
                        <option value="LIVE">Live — apply as you type</option>
                        <option value="BUTTON">On Search button click</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* ── Search / Clear button config ── */}
                {tableForm.grid_apply_mode === 'BUTTON' && (
                  <div>
                    <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">Search &amp; Clear Buttons</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="label">Search button label</label>
                        <input className="input" placeholder="Search" value={tableForm.grid_search_label}
                          onChange={e => setT('grid_search_label', e.target.value)} />
                      </div>
                      <div>
                        <label className="label">Clear button label <span className="text-slate-400 font-normal">(empty = hide)</span></label>
                        <input className="input" placeholder="Clear" value={tableForm.grid_clear_label}
                          onChange={e => setT('grid_clear_label', e.target.value)} />
                      </div>
                      <div>
                        <label className="label">Search button color <span className="text-slate-400 font-normal">(blank = primary color)</span></label>
                        <div className="flex items-center gap-2">
                          <input type="color" className="h-8 w-10 rounded border border-slate-300 cursor-pointer p-0.5"
                            value={tableForm.grid_search_color || '#6366f1'}
                            onChange={e => setT('grid_search_color', e.target.value)} />
                          <input className="input flex-1" placeholder="#6366f1 or leave blank"
                            value={tableForm.grid_search_color}
                            onChange={e => setT('grid_search_color', e.target.value)} />
                        </div>
                      </div>
                      <div>
                        <label className="label">Search button style</label>
                        <select className="input" value={tableForm.grid_search_style} onChange={e => setT('grid_search_style', e.target.value)}>
                          <option value="filled">Filled (solid background)</option>
                          <option value="outline">Outline (border only)</option>
                        </select>
                      </div>
                    </div>
                  </div>
                )}

                {/* ── Add button config ── */}
                <div>
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">Add Button</p>
                  <label className="flex items-center gap-2.5 cursor-pointer select-none mb-3">
                    <input type="checkbox" checked={!!tableForm.grid_add_visible}
                      onChange={e => setT('grid_add_visible', e.target.checked)}
                      className="h-4 w-4 text-pink-600 rounded border-slate-300 focus:ring-pink-500" />
                    <span className="text-sm text-slate-700">Show the <strong>Add</strong> button (create records via modal)</span>
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="label">Add saves to</label>
                      <select className="input" value={tableForm.grid_insert_mode} onChange={e => setT('grid_insert_mode', e.target.value)}>
                        <option value="SELF">This form's own table</option>
                        <option value="TARGET">A different table (linked grid)</option>
                      </select>
                    </div>
                    <div>
                      <label className="label">Add button position</label>
                      <select className="input" value={tableForm.grid_add_position} onChange={e => setT('grid_add_position', e.target.value)}>
                        <option value="HEADER">Header (top-right of page)</option>
                        <option value="FILTER_RIGHT">End of the filter bar</option>
                        <option value="FILTER_LEFT">Start of the filter bar</option>
                        <option value="ABOVE_TABLE">Above the results table</option>
                      </select>
                    </div>
                  </div>
                  {tableForm.grid_insert_mode === 'TARGET' && (
                    <div className="mt-3">
                      <label className="label">Target table (records save here) *</label>
                      <select className="input" value={tableForm.grid_insert_target} onChange={e => setT('grid_insert_target', e.target.value)}>
                        <option value="">— Select target form —</option>
                        {allTables
                          .filter(t => t.table_code !== (tableCode || tableForm.table_code))
                          .map(t => (
                            <option key={t.table_code} value={t.table_code}>{t.display_name} ({t.table_code})</option>
                          ))}
                      </select>
                      <p className="text-xs text-slate-400 mt-1.5">
                        The Add/Edit modal shows the <strong>target</strong> table's fields. A filter marked "seeds new record"
                        is carried into each new row. Display query must return the target's <code className="bg-slate-100 px-1 rounded">id</code>.
                      </p>
                    </div>
                  )}
                </div>

                {/* ── Raw SQL ── */}
                {tableForm.grid_query_mode === 'RAW_SQL' && (
                  <div>
                    <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">Raw SQL Query</p>
                    <textarea rows={6} className="input font-mono text-xs resize-y"
                      placeholder={"SELECT id, vendor_name, category\nFROM form_vendor_directory\nWHERE (:category IS NULL OR category = :category)"}
                      value={tableForm.grid_raw_sql}
                      onChange={e => setT('grid_raw_sql', e.target.value)} />
                    <p className="text-xs text-slate-400 mt-1.5">
                      SELECT-only. Must return an <code className="bg-slate-100 px-1 rounded">id</code> column so rows stay editable.
                      Use <code className="bg-slate-100 px-1 rounded">:filter_code</code> named parameters matching your filter fields.
                    </p>
                  </div>
                )}

                {/* ── Custom display columns ── */}
                <div>
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">
                    Custom Display Columns
                    <span className="ml-2 font-normal normal-case text-slate-400">(leave blank to use show_in_list columns)</span>
                  </p>
                  <textarea rows={5} className="input font-mono text-xs resize-y"
                    placeholder={'[\n  {"key": "customer_name", "label": "Customer"},\n  {"key": "city", "label": "City"}\n]'}
                    value={tableForm.grid_display_columns}
                    onChange={e => setT('grid_display_columns', e.target.value)} />
                  <p className="text-xs text-slate-400 mt-1.5">
                    JSON array of <code className="bg-slate-100 px-1 rounded">{'{key, label}'}</code> pairs.
                    Use with RAW_SQL to show JOIN'd columns (e.g. <code className="bg-slate-100 px-1 rounded">customer_name</code> instead of a lookup label).
                  </p>
                </div>

              </div>

              {/* Footer */}
              <div className="px-6 py-4 border-t border-slate-100 flex justify-end">
                <button onClick={() => setShowGridSettings(false)}
                  className="px-5 py-2 rounded-lg bg-pink-600 text-white text-sm font-semibold hover:bg-pink-700 transition-colors">
                  Done
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── Transaction Settings ─────────────────────────────────── */}
        <div className="order-6 mb-4 p-4 bg-amber-50 border border-amber-200 rounded-lg">
          <label className="flex items-center gap-2.5 cursor-pointer select-none mb-1">
            <input
              type="checkbox"
              checked={!!tableForm.is_transaction}
              onChange={e => {
                setT('is_transaction', e.target.checked)
                if (!e.target.checked) { setT('t_code_id', ''); setT('doc_series_id', '') }
              }}
              className="h-4 w-4 rounded text-amber-600"
            />
            <span className="text-sm font-semibold text-slate-700">Transaction Form</span>
            <span className="text-xs text-slate-400">— links this form to a T-Code and document number series</span>
          </label>

          {tableForm.is_transaction && (
            <div className="grid grid-cols-2 gap-4 mt-3">
              <div>
                <label className="label">Transaction Type (T-Code)</label>
                <SearchableSelect
                  value={tableForm.t_code_id ? String(tableForm.t_code_id) : ''}
                  onChange={v => { setT('t_code_id', v ? Number(v) : ''); setT('doc_series_id', '') }}
                  options={[
                    { value: '', label: '— Select T-Code —' },
                    ...tCodes.map(t => ({ value: String(t.id), label: `${t.trans_type_code} — ${t.trans_type_name}`, hint: t.trans_type_code })),
                  ]}
                  placeholder="— Select T-Code —"
                />
              </div>
              <div>
                <label className="label">Document Series</label>
                {(() => {
                  const selectedTCode = tCodes.find(t => t.id === Number(tableForm.t_code_id))
                  const filtered = selectedTCode
                    ? docSeriesList.filter(s => s.trans_type_code === selectedTCode.trans_type_code)
                    : docSeriesList
                  const seriesLabel = (s) =>
                    s.series_name
                    || (s.form_code
                        ? `${String(s.form_code).replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())} (${s.prefix})`
                        : `${s.prefix}${s.separator}… (${s.trans_type_code || 'any'})`)
                  const opts = [
                    { value: '', label: '— Select Series —' },
                    ...filtered.map(s => ({ value: String(s.id), label: seriesLabel(s), hint: s.prefix })),
                  ]
                  const selectedSeries = docSeriesList.find(s => s.id === Number(tableForm.doc_series_id))
                  const targetCol = selectedSeries?.target_column || 'record_number'
                  return (
                    <>
                      <SearchableSelect
                        value={tableForm.doc_series_id ? String(tableForm.doc_series_id) : ''}
                        onChange={v => setT('doc_series_id', v ? Number(v) : '')}
                        options={opts}
                        placeholder="— Select Series —"
                      />
                      {tableForm.doc_series_id && (
                        <p className="text-xs text-amber-700 mt-1">
                          Number saved into column: <code className="font-mono bg-amber-100 px-1 rounded">{targetCol}</code>
                        </p>
                      )}
                    </>
                  )
                })()}
              </div>
            </div>
          )}
        </div>

        {/* ── Basic Details ── */}
        <div className="order-1 mb-4 p-4 rounded-lg border bg-white border-slate-200">
          <div className="flex items-center gap-2 mb-3">
            <BookOpen className="h-4 w-4 text-slate-500" />
            <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider">Basic Details</h3>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Form Code *</label>
              <input
                className="input"
                value={tableForm.table_code}
                onChange={e => setT('table_code', e.target.value.toLowerCase().replace(/\s+/g, '_').replace(/-/g, '_'))}
                placeholder="e.g. budget_allocation"
                disabled={!isNew || !!presetData}
              />
            </div>
            <div>
              <label className="label">Display Name *</label>
              <TranslationsInput
                value={tableForm.display_name}
                onChange={v => setT('display_name', v)}
                locales={_i18nLocales}
                fromLocale="en"
                placeholder="e.g. Budget Allocation"
              />
            </div>
            <div>
              <label className="label">Form Name</label>
              <input className="input" value={tableForm.table_name} onChange={e => setT('table_name', e.target.value)} placeholder="Same as display name" />
            </div>
            <div>
              <label className="label">Module *</label>
              <SearchableSelect
                value={tableForm.module_code || ''}
                onChange={v => setT('module_code', v || '')}
                placeholder="Search modules..."
                options={(() => {
                  const opts: any[] = [{ value: '', label: '- Select Module -' }]
                  const tops = (modules as any[]).filter(m => !(m.parent_module_code || m.parent))
                    .sort((a: any, b: any) => (a.order_index ?? 0) - (b.order_index ?? 0))
                  for (const t of tops) {
                    const code = t.module_code || t.code
                    const name = t.module_name || t.name || code
                    opts.push({ value: code, label: name, hint: code })
                    const children = (modules as any[]).filter(m => (m.parent_module_code || m.parent) === code)
                      .sort((a: any, b: any) => (a.order_index ?? 0) - (b.order_index ?? 0))
                    for (const c of children) {
                      const ccode = c.module_code || c.code
                      const cname = c.module_name || c.name || ccode
                      opts.push({ value: ccode, label: '    - ' + cname, hint: code + ' / ' + ccode })
                    }
                  }
                  for (const m of (modules as any[])) {
                    const p = m.parent_module_code || m.parent
                    if (p && !tops.some((t: any) => (t.module_code || t.code) === p)) {
                      const code = m.module_code || m.code
                      opts.push({ value: code, label: m.module_name || m.name || code, hint: code })
                    }
                  }
                  return opts
                })()}
              />
            </div>
            <div>
              <label className="label">Icon (emoji)</label>
              <input className="input" value={tableForm.icon} onChange={e => setT('icon', e.target.value)} placeholder="💰" />
            </div>
          </div>
        </div>

        {/* ── Form Variant ─────────────────────────────────────────── */}
        <div className="order-7 mb-4 p-4 bg-slate-50 border border-slate-200 rounded-lg">
          <div className="flex items-center justify-between">
            <button type="button" onClick={() => setVariantOpen(o => !o)} className="flex items-center gap-2 text-left">
              <ChevronRight className={`h-3.5 w-3.5 text-slate-400 transition-transform ${variantOpen ? 'rotate-90' : ''}`} />
              <Layers className="h-4 w-4 text-slate-400" />
              <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider">Form Variant</h3>
            </button>
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                className="h-4 w-4 text-indigo-600"
                checked={!!tableForm.base_table_code}
                onChange={e => {
                  if (!e.target.checked) setT('base_table_code', '')
                  else {
                    // pick first available table that is not this one
                    const first = allTables.find(t => t.table_code !== (tableCode || tableForm.table_code))
                    setT('base_table_code', first?.table_code || '')
                    setVariantOpen(true)
                  }
                }}
              />
              <span className="text-sm text-slate-600">This form is a variant of another form</span>
            </label>
          </div>
          {variantOpen && (
          <p className="text-xs text-slate-400 mb-3 mt-2">
            Multiple forms can share the same database table. Each variant auto-filters and auto-sets
            a fixed column value (e.g. <span className="font-mono">transaction_type = RECEIPT</span>).
          </p>
          )}

          {variantOpen && tableForm.base_table_code && (
            <div className="space-y-4">
              {/* Base form selector */}
              <div>
                <label className="label">Base Form *</label>
                <select
                  className="input"
                  value={tableForm.base_table_code}
                  onChange={e => setT('base_table_code', e.target.value)}
                >
                  <option value="">— Select Base Form —</option>
                  {allTables
                    .filter(t => t.table_code !== (tableCode || tableForm.table_code) && !t.base_table_code)
                    .map(t => (
                      <option key={t.table_code} value={t.table_code}>
                        {t.display_name} ({t.table_code})
                      </option>
                    ))}
                </select>
                <p className="text-xs text-slate-400 mt-1">
                  This variant will share the DB table of the selected base form.
                  Columns are inherited from the base form at generation time.
                </p>
              </div>

              {/* Fixed column values editor */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="label mb-0">Fixed Column Values</label>
                  <button
                    type="button"
                    onClick={() => {
                      const ff = { ...(tableForm.fixed_filters || {}) }
                      ff[''] = ''
                      setT('fixed_filters', ff)
                    }}
                    className="text-xs text-indigo-600 hover:text-indigo-800 flex items-center gap-1 font-medium"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add filter
                  </button>
                </div>
                <p className="text-xs text-slate-400 mb-2">
                  These values are automatically applied on list (WHERE) and create (SET).
                  Users cannot change them.
                </p>

                {Object.keys(tableForm.fixed_filters || {}).length === 0 && (
                  <p className="text-xs text-amber-600 bg-amber-50 border border-amber-200 rounded px-3 py-2">
                    ⚠ No fixed filters set — this variant will show all records from the base table.
                  </p>
                )}

                <div className="space-y-2">
                  {Object.entries(tableForm.fixed_filters || {}).map(([key, val], idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <select
                        className="input flex-1 font-mono text-sm"
                        value={key}
                        onChange={e => {
                          const ff: any = {}
                          Object.entries(tableForm.fixed_filters || {}).forEach(([k, v], i) => {
                            ff[i === idx ? e.target.value : k] = v
                          })
                          setT('fixed_filters', ff)
                        }}
                      >
                        <option value="">— pick column —</option>
                        {(baseTableColumns as any[]).map((c: any) => (
                          <option key={c.column_code} value={c.column_code}>
                            {c.column_label} ({c.column_code})
                          </option>
                        ))}
                      </select>
                      <span className="text-slate-400 font-mono text-sm flex-shrink-0">=</span>
                      <input
                        className="input flex-1 font-mono text-sm"
                        placeholder="hardcoded value"
                        value={val as any}
                        onChange={e => {
                          const ff = { ...(tableForm.fixed_filters || {}) }
                          ff[key] = e.target.value
                          setT('fixed_filters', ff)
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const ff = { ...(tableForm.fixed_filters || {}) }
                          delete ff[key]
                          setT('fixed_filters', ff)
                        }}
                        className="text-slate-400 hover:text-red-500 flex-shrink-0"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Common fields auto-add notice */}
        {isNew && !tableForm.base_table_code && commonFields.length > 0 && (
          <div className="order-2 mb-4 p-3 bg-amber-50 border border-amber-200 rounded-lg">
            <p className="text-xs font-semibold text-amber-800 mb-1.5">⭐ {commonFields.length} Common Fields will be auto-added on Create:</p>
            <div className="flex flex-wrap gap-1.5">
              {commonFields.map(f => (
                <span key={f.field_code} className="text-xs bg-white border border-amber-200 text-amber-700 px-2 py-0.5 rounded font-medium">
                  {f.field_label}
                </span>
              ))}
            </div>
            <p className="text-[10px] text-amber-600 mt-1.5">You can remove or reorder them in the Form Builder after generation.</p>
          </div>
        )}

        {/* Source Tables — only selected tables, collapsible */}
        {tableForm.source_type === 'TABLE' && (
          <div className="order-5 mb-4 p-4 bg-purple-50 border border-purple-200 rounded-lg">
            <button type="button" onClick={() => setSourceOpen(o => !o)} className={`w-full flex items-center justify-between text-left ${sourceOpen ? 'mb-3' : ''}`}>
              <div className="flex items-center gap-2">
                <ChevronRight className={`h-3.5 w-3.5 text-purple-500 flex-shrink-0 transition-transform ${sourceOpen ? 'rotate-90' : ''}`} />
                <Layers className="h-4 w-4 text-purple-500" />
                <h3 className="text-xs font-bold text-purple-800 uppercase tracking-wider">Source Tables</h3>
              </div>
              <div className="flex items-center gap-2">
                {(tableForm.form_type === 'SHUTTLE' || tableForm.form_type === 'FILTER_GRID') && (
                  <span className="text-[10px] text-amber-600 font-medium">max 1 table</span>
                )}
                {tableForm.form_type === 'HEAD_LINES' && (
                  <span className="text-[10px] text-blue-600 font-medium">HEAD + LINES (max 2)</span>
                )}
                {tableForm.form_type === 'WIZARD' && (
                  <span className="text-[10px] text-violet-600 font-medium">1 per step</span>
                )}
                {tableForm.form_type === 'TABBED' && (
                  <span className="text-[10px] text-violet-600 font-medium">1 per tab</span>
                )}
                <span className="text-[10px] text-purple-500">
                  {(tableForm.source_tables || []).length} table{(tableForm.source_tables || []).length !== 1 ? 's' : ''} selected
                </span>
              </div>
            </button>
            {sourceOpen && (<>
            {/* Collection tables (line / sub / documents) — read-only; managed via Manage Collections */}
            {tableForm.form_type === 'HEAD_LINES' && _children.length > 0 && (
              <div className="mb-3 flex flex-wrap items-center gap-2">
                {_children.map((ch, i) => (
                  <React.Fragment key={i}>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-purple-200 text-purple-700 text-xs font-medium">
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-purple-100">{ch.render === 'tab' ? 'DOC/TAB' : 'LINE'}</span>
                      {ch.table || '—'}
                    </span>
                    {(ch.sub_tables || []).map((st, si) => (
                      <span key={si} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-indigo-200 text-indigo-700 text-xs font-medium">
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-100">SUB</span>
                        {st.table || '—'}
                      </span>
                    ))}
                  </React.Fragment>
                ))}
                <span className="text-[10px] text-slate-400">— collection tables (edit fields in their column tabs; manage via “Manage Collections”)</span>
              </div>
            )}
            {(tableForm.source_tables || []).length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-3">
                No tables selected. Use "New Form Setup" to add source tables.
              </p>
            ) : (
              <div className="space-y-2">
                {(tableForm.source_tables || []).map((tableName, tableIndex) => {
                  const t             = allSourceTables.find(x => x.table_name === tableName)
                  const isOpen        = expandedTables.has(tableName)
                  const selCols       = srcColSel[tableName] || []
                  const isLinesTable  = tableForm.form_type === 'HEAD_LINES' && tableIndex > 0
                  const targetColumns = isLinesTable ? linesColumns : columns
                  const existingCodes = new Set(targetColumns.map(c => c.column_code))
                  const importedCount = targetColumns.filter(c => c.source_table === tableName).length
                  const fkCol         = (tableForm.source_table_links || {})[tableName] || ''
                  return (
                    <div key={tableName} className="rounded-lg border border-purple-200 overflow-hidden">
                      {/* Collapsible header */}
                      <button
                        type="button"
                        onClick={() => {
                          const wasOpen = expandedTables.has(tableName)
                          toggleTable(tableName)
                          // Auto-select all columns when expanding a table with no imports and no prior selection
                          if (!wasOpen && importedCount === 0 && !srcColSel[tableName]?.length && t) {
                            const all = t.columns.map(c => c.column_name)
                            setSrcColSel(prev => ({ ...prev, [tableName]: all }))
                          }
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2.5 bg-purple-100 hover:bg-purple-150 transition-colors text-left"
                      >
                        <ChevronRight className={`h-3.5 w-3.5 text-purple-600 flex-shrink-0 transition-transform ${isOpen ? 'rotate-90' : ''}`} />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="text-xs font-semibold text-slate-800 font-mono">{tableName}</p>
                            {tableForm.form_type === 'HEAD_LINES' && (
                              <span className={`text-[9px] px-1.5 py-0.5 rounded font-bold ${tableIndex === 0 ? 'bg-blue-200 text-blue-800' : 'bg-teal-200 text-teal-800'}`}>
                                {tableIndex === 0 ? 'HEAD' : 'LINES'}
                              </span>
                            )}
                            {tableForm.form_type === 'WIZARD' && (
                              <span className="text-[9px] bg-violet-100 text-violet-700 px-1.5 py-0.5 rounded font-bold">Step {tableIndex + 1}</span>
                            )}
                            {tableForm.form_type === 'TABBED' && (
                              <span className="text-[9px] bg-violet-100 text-violet-700 px-1.5 py-0.5 rounded font-bold">Tab {tableIndex + 1}</span>
                            )}
                          </div>
                          <p className="text-[10px] text-slate-500">
                            {t ? `${t.columns.length} column${t.columns.length !== 1 ? 's' : ''}` : 'Loading…'}
                            {importedCount > 0 && (
                              <span className="ml-1.5 text-green-600 font-medium">· {importedCount} imported</span>
                            )}
                          </p>
                        </div>
                        {importedCount > 0 && (
                          <span className="text-[10px] bg-green-100 text-green-700 px-1.5 py-0.5 rounded-full font-medium flex-shrink-0">
                            {importedCount} cols
                          </span>
                        )}
                        {(() => {
                          // "to import" should count only columns not yet registered on this form.
                          // Otherwise re-opening the picker after an import still shows a stale
                          // "5 to import" badge because the selection state includes done columns.
                          const netToImport = selCols.filter(n => !existingCodes.has(n)).length
                          return netToImport > 0 ? (
                            <span className="text-[10px] bg-purple-300 text-purple-800 px-1.5 py-0.5 rounded-full font-medium flex-shrink-0">
                              {netToImport} to import
                            </span>
                          ) : null
                        })()}
                      </button>

                      {/* FK column dropdown — only for secondary tables (index > 0) */}
                      {tableIndex > 0 && (
                        <div className="px-3 py-2 bg-indigo-50 border-t border-purple-200 flex items-center gap-2">
                          <span className="text-[10px] text-indigo-700 font-medium whitespace-nowrap">
                            {tableForm.form_type === 'HEAD_LINES' ? 'Link to HEAD via:' : 'Link via column:'}
                          </span>
                          <select
                            value={fkCol}
                            onChange={e => setTableForm(prev => ({
                              ...prev,
                              source_table_links: {
                                ...(prev.source_table_links || {}),
                                [tableName]: e.target.value,
                              },
                            }))}
                            className="flex-1 text-[11px] font-mono border border-purple-300 rounded px-2 py-1 bg-white focus:outline-none focus:border-indigo-500"
                          >
                            <option value="">— select FK column —</option>
                            {(t?.columns || []).map(col => (
                              <option key={col.column_name} value={col.column_name}>
                                {col.column_name} ({col.data_type})
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      {/* Column picker — visible when expanded */}
                      {isOpen && t && (
                        <div className="border-t border-purple-200">
                          <div className="max-h-40 overflow-y-auto divide-y divide-purple-100">
                            {t.columns.map(col => {
                              const isSel  = selCols.includes(col.column_name)
                              const isDone = existingCodes.has(col.column_name)
                              return (
                                <label
                                  key={col.column_name}
                                  className={`flex items-center gap-2.5 px-4 py-1.5 bg-white transition-colors ${
                                    isDone ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:bg-purple-50'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={isSel || isDone}
                                    disabled={isDone}
                                    onChange={() => {
                                      if (isDone) return
                                      setSrcColSel(prev => {
                                        const cur = prev[tableName] || []
                                        return {
                                          ...prev,
                                          [tableName]: isSel
                                            ? cur.filter(n => n !== col.column_name)
                                            : [...cur, col.column_name],
                                        }
                                      })
                                    }}
                                    className="h-3 w-3 text-purple-600 flex-shrink-0"
                                  />
                                  <span className="text-[11px] font-mono text-slate-700 flex-1 truncate">{col.column_name}</span>
                                  <span className="text-[10px] text-slate-400 font-mono">{col.data_type}</span>
                                  {isDone && <span className="text-[10px] text-green-600 font-medium">✓</span>}
                                </label>
                              )
                            })}
                          </div>

                          {/* Import bar */}
                          <div className="px-4 py-2 bg-purple-50 border-t border-purple-200 flex items-center justify-between gap-3">
                            <button
                              type="button"
                              onClick={() => {
                                const all    = t.columns.map(c => c.column_name).filter(n => !existingCodes.has(n))
                                const allSel = all.every(n => selCols.includes(n))
                                setSrcColSel(prev => ({ ...prev, [tableName]: allSel ? [] : all }))
                              }}
                              className="text-[11px] text-purple-600 hover:text-purple-800 underline"
                            >
                              {t.columns.filter(c => !existingCodes.has(c.column_name)).every(c => selCols.includes(c.column_name))
                                ? 'Deselect all'
                                : 'Select all'}
                            </button>
                            {(() => {
                              const netToImport = selCols.filter(n => !existingCodes.has(n))
                              return netToImport.length > 0 ? (
                                <button
                                  type="button"
                                  onClick={() => handleImportCols(tableName, t.columns, netToImport, tableIndex)}
                                  disabled={!tableSaved || importingFrom === tableName}
                                  className="text-[11px] font-semibold bg-purple-600 text-white px-3 py-1 rounded-lg hover:bg-purple-700 disabled:opacity-50 flex items-center gap-1"
                                >
                                  {importingFrom === tableName
                                    ? <><Loader2 className="h-3 w-3 animate-spin" /> Importing…</>
                                    : `Import ${netToImport.length} column${netToImport.length !== 1 ? 's' : ''} →`}
                                </button>
                              ) : (
                                <span className="text-[11px] text-slate-400">
                                  {selCols.length > 0 ? 'All selected columns are already imported' : 'Select columns to import'}
                                </span>
                              )
                            })()}
                          </div>
                          {!tableSaved && selCols.length > 0 && (
                            <p className="px-4 pb-2 text-[10px] text-amber-600">Save the form first to import columns.</p>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
            </>)}
          </div>
        )}

        {/* Link Columns → Lines — only for HEAD_LINES; uses the lines table already
            chosen in Source Tables. Copies the picked head field values onto every line. */}
        {tableForm.form_type === 'HEAD_LINES' && (
          <div className="order-5 mb-4 p-4 bg-teal-50 border border-teal-200 rounded-lg">
            <button type="button" onClick={() => setLinkColsOpen(o => !o)} className="w-full flex items-center justify-between gap-3 text-left">
              <div>
                <label className="label mb-0 text-teal-800 cursor-pointer">Link Columns → Lines</label>
                <p className="text-xs text-slate-500 mt-0.5">
                  Head fields copied onto every line row (e.g. Financial Year, Office).
                  {(tableForm.link_columns || []).length > 0 && <span className="text-teal-600 font-medium"> · {tableForm.link_columns.length} linked</span>}
                </p>
              </div>
              <span className="text-teal-600 text-lg leading-none">{linkColsOpen ? '−' : '+'}</span>
            </button>
            {linkColsOpen && (<>
            <p className="text-xs text-slate-500 mt-2 mb-2.5">
              The lines table needs a column of the same name to receive each linked value.
            </p>
            {columns.length === 0 ? (
              <p className="text-xs text-slate-400 italic">Add head columns first, then choose which link to the lines.</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {columns.map(c => {
                  const on = (tableForm.link_columns || []).includes(c.column_code)
                  return (
                    <button key={c.column_code} type="button"
                      onClick={() => setT('link_columns',
                        on ? (tableForm.link_columns || []).filter(x => x !== c.column_code)
                           : [...(tableForm.link_columns || []), c.column_code])}
                      title={on ? 'Click to unlink' : 'Click to link to lines'}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-full border transition-all cursor-pointer hover:shadow-sm"
                      style={on
                        ? { background: '#ccfbf1', color: '#0f766e', borderColor: '#5eead4' }
                        : { background: '#f8fafc', color: '#64748b', borderColor: '#e2e8f0' }}>
                      {on ? <Check className="h-3 w-3" /> : <Plus className="h-3 w-3 opacity-60" />}
                      {c.column_label || c.column_code}
                    </button>
                  )
                })}
              </div>
            )}
            {(tableForm.link_columns || []).length > 0 && (
              <p className="text-[11px] text-teal-600 mt-2">{tableForm.link_columns.length} column(s) linked — save the form to apply.</p>
            )}
            </>)}
          </div>
        )}

        {/* ── Relation Entry Setup — configure 1..5 levels mapped onto source-table FK columns ── */}
        {tableForm.form_type === 'RELATION' && (() => {
          const _rc: any = tableForm.relation_config || { levels: [], cascade: true }
          const _levels: any[] = Array.isArray(_rc.levels) ? _rc.levels : []
          const setRC = (patch: any) => setTableForm(f => ({ ...f, relation_config: { ...(f.relation_config || {}), ...patch } }))
          const setLevels = (arr: any[]) => setRC({ levels: arr })
          const addLevel = () => {
            if (_levels.length >= 5) return
            setLevels([..._levels, { key: '', label: '', source_ref: '', display: 'code,name', cascade: _levels.length > 0, multi: false }])
          }
          const updateLvl = (i: number, patch: any) => setLevels(_levels.map((l, li) => li === i ? { ...l, ...patch } : l))
          const removeLvl = (i: number) => setLevels(_levels.filter((_, li) => li !== i))
          const moveLvl = (i: number, dir: -1 | 1) => {
            const j = i + dir; if (j < 0 || j >= _levels.length) return
            const arr = [..._levels]; [arr[i], arr[j]] = [arr[j], arr[i]]; setLevels(arr)
          }
          // Source table's columns for the "Column" dropdown per level.
          const _srcTbl = (tableForm.source_tables || [])[0]
          const _srcCols: any[] = _srcTbl
            ? (((allSourceTables as any[]).find((t: any) => t.table_name === _srcTbl)?.columns) || [])
            : []
          const _mastersOpts = [
            { value: '', label: '— Pick a master —' },
            ...(masterTables as any[]).map((m: any) => ({ value: m.code, label: `${m.name} (${m.code})`, hint: m.group })),
          ]
          const _fkColOpts = [
            { value: '', label: '— Pick a column —' },
            ..._srcCols.filter((c: any) => (c.column_name || c.name || '').endsWith('_id') || (c.data_type || '').toUpperCase() === 'INTEGER')
              .map((c: any) => ({ value: c.column_name || c.name, label: c.column_name || c.name, hint: c.data_type })),
          ]
          return (
            <div className="order-4 mb-4 p-4 bg-emerald-50 border border-emerald-200 rounded-lg space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <span className="label mb-0 text-emerald-800">🌳 Relation Entry — Levels</span>
                  <p className="text-xs text-slate-500 mt-1">Configure 1–5 levels. Each maps to a FK column on the source table. Pick the master that supplies the picker options.</p>
                </div>
                <button type="button" onClick={addLevel} disabled={_levels.length >= 5}
                  className="text-xs font-semibold px-3 py-1 rounded bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-40">
                  + Add Level ({_levels.length}/5)
                </button>
              </div>
              {!_srcTbl && (
                <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded p-2">
                  Pick a source table in <strong>Source Tables</strong> first — RELATION forms map levels onto its FK columns.
                </p>
              )}
              {_levels.length === 0 && (
                <div className="text-xs text-slate-500 italic p-4 text-center border border-dashed border-emerald-300 rounded">
                  No levels yet. Click <strong>+ Add Level</strong> to start.
                </div>
              )}
              {_levels.map((lvl, i) => {
                const isLeaf = i === _levels.length - 1
                return (
                  <div key={i} className="rounded-lg border border-emerald-200 bg-white p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-emerald-800">
                        Level {i + 1}{isLeaf ? ' (Leaf)' : ''}
                      </span>
                      <div className="flex items-center gap-1">
                        <button type="button" onClick={() => moveLvl(i, -1)} disabled={i === 0} className="w-6 h-6 rounded text-slate-500 hover:bg-slate-100 disabled:opacity-30">↑</button>
                        <button type="button" onClick={() => moveLvl(i, 1)} disabled={i === _levels.length - 1} className="w-6 h-6 rounded text-slate-500 hover:bg-slate-100 disabled:opacity-30">↓</button>
                        <button type="button" onClick={() => removeLvl(i)} className="w-6 h-6 rounded text-red-500 hover:bg-red-50">✕</button>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="label text-[11px]">Column (FK on source table)</label>
                        <SearchableSelect
                          value={lvl.key || ''}
                          onChange={v => updateLvl(i, { key: v || '' })}
                          options={_fkColOpts}
                          placeholder="Search columns…"
                        />
                      </div>
                      <div>
                        <label className="label text-[11px]">Label</label>
                        <input className="input" value={lvl.label || ''} onChange={e => updateLvl(i, { label: e.target.value })} placeholder="e.g. Department" />
                      </div>
                      <div>
                        <label className="label text-[11px]">Picker Source (master)</label>
                        <SearchableSelect
                          value={lvl.source_ref || ''}
                          onChange={v => updateLvl(i, { source_ref: v || '' })}
                          options={_mastersOpts}
                          placeholder="Search masters…"
                        />
                      </div>
                      <div>
                        <label className="label text-[11px]">Display fields (comma-sep)</label>
                        <input className="input font-mono text-xs" value={lvl.display || ''} onChange={e => updateLvl(i, { display: e.target.value })} placeholder="code,name" />
                      </div>
                    </div>
                    {/* Cascade config — level 2+ can filter the picker by parent value.
                        Three modes: NONE (all rows) / DIRECT (col on the source master) /
                        JUNCTION (many-to-many via a link table like departments_major_heads). */}
                    {i > 0 && (
                      <div className="p-2 rounded border border-emerald-200 bg-emerald-50/40 space-y-2">
                        <label className="text-[11px] font-semibold text-emerald-900">Cascade from parent (Level {i})</label>
                        <select
                          className="input text-xs"
                          value={(lvl.cascade_mode || 'NONE').toUpperCase()}
                          onChange={e => updateLvl(i, { cascade_mode: e.target.value })}
                        >
                          <option value="NONE">None — show every row in the source</option>
                          <option value="DIRECT">Direct — filter by a column on the source master</option>
                          <option value="JUNCTION">Junction — many-to-many via a link table</option>
                        </select>
                        {(lvl.cascade_mode || 'NONE').toUpperCase() === 'DIRECT' && (
                          <div>
                            <label className="text-[10px] text-emerald-900">Cascade column (on <code className="font-mono">{lvl.source_ref || 'source'}</code>)</label>
                            <input className="input text-xs font-mono" placeholder="e.g. major_head_id"
                              value={lvl.cascade_col || ''}
                              onChange={e => updateLvl(i, { cascade_col: e.target.value })} />
                            <p className="text-[10px] text-slate-500 mt-1">
                              Matches parent's value against this column. Example: on <code>master_scheme</code> use <code>major_head_id</code>.
                            </p>
                          </div>
                        )}
                        {(lvl.cascade_mode || 'NONE').toUpperCase() === 'JUNCTION' && (
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <div>
                              <label className="text-[10px] text-emerald-900">Junction table</label>
                              <SearchableSelect
                                value={lvl.cascade_junction || ''}
                                onChange={v => updateLvl(i, { cascade_junction: v || '' })}
                                options={[
                                  { value: '', label: '— Pick —' },
                                  ...(allSourceTables as any[]).map((t: any) => ({ value: t.table_name, label: t.table_name })),
                                ]}
                                placeholder="Search tables…"
                              />
                            </div>
                            <div>
                              <label className="text-[10px] text-emerald-900">Parent column (on junction)</label>
                              <input className="input text-xs font-mono" placeholder="e.g. dept_id"
                                value={lvl.cascade_junction_parent_col || ''}
                                onChange={e => updateLvl(i, { cascade_junction_parent_col: e.target.value })} />
                            </div>
                            <div>
                              <label className="text-[10px] text-emerald-900">Child column (on junction)</label>
                              <input className="input text-xs font-mono" placeholder="e.g. major_head_id"
                                value={lvl.cascade_junction_child_col || ''}
                                onChange={e => updateLvl(i, { cascade_junction_child_col: e.target.value })} />
                            </div>
                            <p className="text-[10px] text-slate-500 sm:col-span-3">
                              Example — filter Major Heads by the picked Department: junction <code>departments_major_heads</code>, parent <code>dept_id</code>, child <code>major_head_id</code>.
                            </p>
                          </div>
                        )}
                      </div>
                    )}
                    <div className="flex items-center gap-4">
                      {isLeaf && (
                        <label className="text-[11px] text-slate-700 flex items-center gap-1.5 cursor-pointer">
                          <input type="checkbox" className="h-3.5 w-3.5 accent-emerald-600"
                            checked={!!lvl.multi}
                            onChange={e => updateLvl(i, { multi: e.target.checked })} />
                          Multiple values — shuttle at last step
                        </label>
                      )}
                    </div>
                  </div>
                )
              })}
              <label className="text-[11px] text-slate-700 flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" className="h-3.5 w-3.5 accent-emerald-600"
                  checked={_rc.cascade !== false}
                  onChange={e => setRC({ cascade: e.target.checked })} />
                Global cascade — child pickers filter by every parent above
              </label>
              <p className="text-[10px] text-emerald-800">
                Physical table: <code className="font-mono">{_srcTbl || '(pick a source table above)'}</code>. Add a UNIQUE constraint on the level tuple in DB Designer to prevent duplicates.
              </p>
            </div>
          )
        })()}

        {/* ── Batch Grid Setup — editable after creation (head/line, section, filter, matrix) ── */}
        {tableForm.form_type === 'BATCH_GRID' && (
          <div className="order-4 mb-4 p-4 bg-amber-50 border border-amber-200 rounded-lg space-y-4">
            <button type="button" onClick={() => setBgOpen(o => !o)} className="w-full flex items-start justify-between gap-3 text-left">
              <div>
                <span className="label mb-0 text-amber-800">Batch Grid Setup</span>
                <p className="text-xs text-slate-500 mt-1">Assign each column to the <strong>batch head</strong> or the <strong>lines</strong>, name head sections, and pick which columns filter the lines grid. Change any time — <strong>save &amp; regenerate</strong> to apply.</p>
              </div>
              <span className="flex items-center gap-1.5 text-xs font-semibold text-amber-700 flex-shrink-0 mt-0.5">
                {bgOpen ? 'Hide' : 'Configure'}
                {bgOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
              </span>
            </button>

            {bgOpen && (<>
            {_bgCols.length === 0 ? (
              <p className="text-xs text-slate-400 italic">Add columns first, then map them here.</p>
            ) : (
              <div className="rounded-lg border border-amber-200 overflow-hidden bg-white">
                <div className="grid grid-cols-[1fr_150px_1fr_70px] gap-2 px-3 py-1.5 bg-amber-100/60 text-[10px] font-bold text-amber-800 uppercase tracking-wide">
                  <span>Column</span><span>Placement</span><span>Head Section</span><span className="text-center">Filter</span>
                </div>
                <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
                  {_bgCols.map(c => {
                    const head = bgIsHead(c.column_code)
                    return (
                      <div key={c.column_code} className="grid grid-cols-[1fr_150px_1fr_70px] gap-2 px-3 py-2 items-center">
                        <span className="text-xs font-mono text-slate-700 truncate" title={c.column_code}>{c.column_label || c.column_code}</span>
                        <div className="flex rounded-lg overflow-hidden border border-slate-200 text-[11px] w-fit">
                          <button type="button" onClick={() => bgSetRole(c.column_code, true)}  className={`px-2 py-0.5 font-semibold ${head ? 'bg-indigo-600 text-white' : 'bg-white text-slate-500'}`}>HEAD</button>
                          <button type="button" onClick={() => bgSetRole(c.column_code, false)} className={`px-2 py-0.5 font-semibold ${!head ? 'bg-teal-600 text-white' : 'bg-white text-slate-500'}`}>LINE</button>
                        </div>
                        {head
                          ? <input value={bgSection(c.column_code)} onChange={e => bgSetSection(c.column_code, e.target.value)} placeholder="Details" className="text-xs border border-slate-200 rounded px-2 py-1" />
                          : <span className="text-[10px] text-slate-300">—</span>}
                        <div className="text-center">
                          <input type="checkbox" checked={bgIsFilter(c.column_code)} onChange={() => bgToggleFilter(c.column_code)} className="h-3.5 w-3.5 accent-amber-600" title="Show as a filter on the lines grid" />
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {/* Lines grid columns — pick which line columns show in the lines table & their order */}
            {_bgLineCols.length > 0 && (
              <div className="rounded-lg border border-amber-200 bg-white p-3">
                <p className="text-[11px] font-bold text-amber-800 uppercase tracking-wide mb-1">Lines Grid Columns</p>
                <p className="text-[11px] text-slate-500 mb-3">Tick the line columns to show in the lines table (the rest stay in the Add/Edit Line form only). Reorder with the arrows. If none are ticked, the first 6 line columns are shown.</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5">
                  {_bgLineCols.map(c => {
                    const on = bgInGrid(c.column_code)
                    const pos = _bgGrid.indexOf(c.column_code)
                    return (
                      <div key={c.column_code} className="flex items-center gap-2">
                        <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer flex-1 min-w-0">
                          <input type="checkbox" checked={on} onChange={() => bgToggleGrid(c.column_code)} className="h-3.5 w-3.5 accent-amber-600" />
                          <span className="truncate" title={c.column_code}>{c.column_label || c.column_code}</span>
                        </label>
                        {on && (
                          <span className="flex items-center gap-0.5 flex-shrink-0">
                            <span className="text-[10px] text-slate-400 w-4 text-right">{pos + 1}</span>
                            <button type="button" onClick={() => bgMoveGrid(c.column_code, -1)} disabled={pos <= 0} className="px-1 text-slate-400 hover:text-amber-600 disabled:opacity-30" title="Move up">↑</button>
                            <button type="button" onClick={() => bgMoveGrid(c.column_code, +1)} disabled={pos >= _bgGrid.length - 1} className="px-1 text-slate-400 hover:text-amber-600 disabled:opacity-30" title="Move down">↓</button>
                          </span>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="label">Approval Mode</label>
                <SearchableSelect
                  value={_bc.line_approval_mode || 'WORKFLOW'}
                  onChange={v => setBC({ line_approval_mode: v })}
                  options={[{ value: 'WORKFLOW', label: 'Workflow (batch-level)' }, { value: 'LINE_BULK', label: 'Line bulk approve/delete' }]}
                  searchable={false}
                />
              </div>
              <div>
                <label className="label">Line Entry Mode</label>
                <SearchableSelect
                  value={tableForm.line_entry_mode || 'MODAL'}
                  onChange={v => setT('line_entry_mode', v)}
                  options={[
                    { value: 'MODAL',  label: 'Modal dialog (default) — full form validation' },
                    { value: 'INLINE', label: 'Inline row — add + type directly in the grid' },
                  ]}
                  searchable={false}
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  INLINE appends a blank editable row to the grid; save on Enter or when you click the row's ✓. Great for fast bulk entry — one hand on the keyboard.
                </p>
              </div>
              <div className="flex flex-col justify-end pb-1 gap-1.5">
                <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                  <input type="checkbox" checked={!!_bc.show_head_on_line} onChange={e => setBC({ show_head_on_line: e.target.checked })} className="h-4 w-4 accent-amber-600" />
                  Show batch header while adding a line
                </label>
                <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                  <input type="checkbox" checked={_bc.show_bulk_add !== false} onChange={e => setBC({ show_bulk_add: e.target.checked })} className="h-4 w-4 accent-amber-600" />
                  Show <strong className="font-semibold">Bulk Add</strong> button on the lines toolbar
                </label>
                <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                  <input type="checkbox" checked={_bc.show_status_filter !== false} onChange={e => setBC({ show_status_filter: e.target.checked })} className="h-4 w-4 accent-amber-600" />
                  Show <strong className="font-semibold">Status</strong> filter on the lines toolbar
                </label>
                <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                  <input type="checkbox" checked={_bc.show_load_lines !== false} onChange={e => setBC({ show_load_lines: e.target.checked })} className="h-4 w-4 accent-amber-600" />
                  Show <strong className="font-semibold">Load Lines</strong> button (only visible when a Line Source is configured)
                </label>
              </div>
              <div>
                <label className="label">Bulk-Add Matrix — Dimension 1</label>
                <SearchableSelect
                  value={_bc.matrix_dim_1 || ''}
                  onChange={v => setBC({ matrix_dim_1: v || null })}
                  options={[{ value: '', label: '— None —' }, ..._bgCols.filter(c => !bgIsHead(c.column_code)).map(c => ({ value: c.column_code, label: c.column_label || c.column_code, hint: c.column_code }))]}
                  placeholder="— None —"
                />
              </div>
              <div>
                <label className="label">Bulk-Add Matrix — Dimension 2</label>
                <SearchableSelect
                  value={_bc.matrix_dim_2 || ''}
                  onChange={v => setBC({ matrix_dim_2: v || null })}
                  options={[{ value: '', label: '— None —' }, ..._bgCols.filter(c => !bgIsHead(c.column_code)).map(c => ({ value: c.column_code, label: c.column_label || c.column_code, hint: c.column_code }))]}
                  placeholder="— None —"
                />
              </div>
            </div>
            <p className="text-[11px] text-amber-700">Head columns marked as a filter are auto-added to link columns so their value reaches the line rows.</p>

            {/* ── Line Source — config-driven loader (form or table) ── */}
            {(() => {
              const _lsEnabled = _bc.show_load_lines !== false
              return (
            <div className={`mt-4 pt-4 border-t border-amber-200 space-y-3 relative ${_lsEnabled ? '' : 'opacity-50 pointer-events-none select-none'}`} aria-disabled={!_lsEnabled}>
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-amber-800 uppercase tracking-wide">Line Source — load lines from a form or table</p>
                {!_lsEnabled && (
                  <span className="text-[11px] text-amber-700 italic">Enable "Show Load Lines" above to configure</span>
                )}
              </div>

              {/* Source type toggle */}
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-slate-700">Source type:</span>
                <div className="inline-flex rounded-lg border border-amber-300 bg-white overflow-hidden">
                  <button type="button" onClick={() => setLS({ source_type: 'FORM', source_table: undefined })}
                    className={`px-3 py-1 text-xs font-medium ${_lsType === 'FORM' ? 'bg-amber-500 text-white' : 'text-amber-800 hover:bg-amber-50'}`}>
                    Form
                  </button>
                  <button type="button" onClick={() => setLS({ source_type: 'TABLE', source_form: undefined, source_scope: undefined })}
                    className={`px-3 py-1 text-xs font-medium border-l border-amber-300 ${_lsType === 'TABLE' ? 'bg-amber-500 text-white' : 'text-amber-800 hover:bg-amber-50'}`}>
                    Table
                  </button>
                </div>
                <span className="text-[11px] text-amber-700">
                  {_lsType === 'FORM' ? 'Load from records of another registered form' : 'Load from a physical DB table (e.g. master lookup)'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {_lsType === 'FORM' ? (
                  <>
                    <div>
                      <label className="label">Source form</label>
                      <SearchableSelect
                        value={_ls.source_form || ''}
                        onChange={v => setLS({ source_form: v || undefined })}
                        options={[{ value: '', label: '— Select a form —' }, ...(allTables || []).filter((t: any) => t.table_code !== (tableCode || tableForm.table_code)).map((t: any) => ({ value: t.table_code, label: `${t.display_name || t.table_code} (${t.table_code})`, hint: t.table_code }))]}
                        placeholder="— Select a form —"
                      />
                    </div>
                    <div>
                      <label className="label">Source scope</label>
                      <select value={_ls.source_scope || 'LINES'} onChange={e => setLS({ source_scope: e.target.value })} className="input">
                        <option value="LINES">Line rows</option>
                        <option value="HEADS">Head rows</option>
                        <option value="ALL">All rows</option>
                      </select>
                    </div>
                  </>
                ) : (
                  <div className="sm:col-span-2">
                    <label className="label">Source table</label>
                    <SearchableSelect
                      value={_ls.source_table || ''}
                      onChange={v => setLS({ source_table: v || undefined })}
                      options={[{ value: '', label: '— Select a table —' }, ...(allSourceTables || []).map((t: any) => ({ value: t.table_name, label: `${t.table_name} (${(t.columns || []).length} cols)`, hint: t.table_name }))]}
                      placeholder="— Select a table —"
                    />
                  </div>
                )}
                <div>
                  <label className="label">Load mode</label>
                  <select value={_ls.load_mode || 'BUTTON'} onChange={e => setLS({ load_mode: e.target.value })} className="input">
                    <option value="BUTTON">Button</option>
                    <option value="ON_CHANGE">Auto on trigger change</option>
                  </select>
                </div>
                <div>
                  <label className="label">Trigger head field (for ON_CHANGE)</label>
                  <SearchableSelect
                    value={_ls.trigger_field || ''}
                    onChange={v => setLS({ trigger_field: v || undefined })}
                    options={[{ value: '', label: '— None —' }, ..._bgCols.filter(c => bgIsHead(c.column_code)).map(c => ({ value: c.column_code, label: c.column_label || c.column_code, hint: c.column_code }))]}
                    placeholder="— None —"
                  />
                </div>
                <div>
                  <label className="label">Load button label</label>
                  <input value={_ls.load_label || ''} onChange={e => setLS({ load_label: e.target.value || undefined })} placeholder="Load Lines" className="input" />
                </div>
                <div>
                  <label className="label">Static source filter (SQL, optional)</label>
                  <input value={_ls.source_filter || ''} onChange={e => setLS({ source_filter: e.target.value || undefined })} placeholder="is_active = true" className="input" />
                </div>
              </div>

              {/* Match rules repeater */}
              <div className="rounded-lg border border-amber-200 bg-white p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-semibold text-amber-800">Match rules</p>
                    <p className="text-[11px] text-amber-700">Filter source rows by matching head-field values to source columns.</p>
                  </div>
                  <button type="button" onClick={() => setLsMatch([..._lsMatch, { head_field: '', source_col: '' }])}
                    className="text-xs px-2 py-1 rounded bg-amber-500 text-white hover:bg-amber-600">+ Add rule</button>
                </div>
                {_lsMatch.length === 0 ? (
                  <p className="text-[11px] text-slate-500 italic">No rules — every source row will be considered (limited by the static filter only).</p>
                ) : (
                  <div className="space-y-1.5">
                    {_lsMatch.map((m, i) => (
                      <div key={i} className="grid grid-cols-[1fr_auto_1fr_auto] items-center gap-2">
                        <SearchableSelect
                          value={m.head_field || ''}
                          onChange={v => setLsMatch(_lsMatch.map((x, xi) => xi === i ? { ...x, head_field: v || '' } : x))}
                          options={[{ value: '', label: '— Head field —' }, ..._bgCols.filter(c => bgIsHead(c.column_code)).map(c => ({ value: c.column_code, label: c.column_label || c.column_code, hint: c.column_code }))]}
                          placeholder="— Head field —"
                        />
                        <span className="text-slate-400 text-xs">→</span>
                        {_lsSourceCols.length > 0 ? (
                          <SearchableSelect
                            value={m.source_col || ''}
                            onChange={v => setLsMatch(_lsMatch.map((x, xi) => xi === i ? { ...x, source_col: v || '' } : x))}
                            options={[{ value: '', label: '— Source column —' }, ..._lsSourceCols]}
                            placeholder="— Source column —"
                          />
                        ) : (
                          <input value={m.source_col || ''} onChange={e => setLsMatch(_lsMatch.map((x, xi) => xi === i ? { ...x, source_col: e.target.value } : x))} placeholder="source column name" className="input" />
                        )}
                        <button type="button" onClick={() => setLsMatch(_lsMatch.filter((_, xi) => xi !== i))}
                          className="text-red-500 hover:text-red-700 text-xs px-2 py-1">✕</button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Seed columns repeater */}
              <div className="rounded-lg border border-amber-200 bg-white p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-semibold text-amber-800">Seed columns (source → target)</p>
                    <p className="text-[11px] text-amber-700">Each matched source row becomes one line; these columns are copied read-only. Unmapped line fields stay blank for entry.</p>
                  </div>
                  <button type="button" onClick={() => setLsSeed([..._lsSeed, { source_col: '', target_col: '' }])}
                    className="text-xs px-2 py-1 rounded bg-amber-500 text-white hover:bg-amber-600">+ Add column</button>
                </div>
                {_lsSeed.length === 0 ? (
                  <p className="text-[11px] text-slate-500 italic">No columns mapped — matched source rows will produce empty line stubs.</p>
                ) : (
                  <div className="space-y-1.5">
                    {_lsSeed.map((s, i) => (
                      <div key={i} className="grid grid-cols-[1fr_auto_1fr_auto] items-center gap-2">
                        {_lsSourceCols.length > 0 ? (
                          <SearchableSelect
                            value={s.source_col || ''}
                            onChange={v => setLsSeed(_lsSeed.map((x, xi) => xi === i ? { ...x, source_col: v || '' } : x))}
                            options={[{ value: '', label: '— Source column —' }, ..._lsSourceCols]}
                            placeholder="— Source column —"
                          />
                        ) : (
                          <input value={s.source_col || ''} onChange={e => setLsSeed(_lsSeed.map((x, xi) => xi === i ? { ...x, source_col: e.target.value } : x))} placeholder="source column name" className="input" />
                        )}
                        <span className="text-slate-400 text-xs">→</span>
                        <SearchableSelect
                          value={s.target_col || ''}
                          onChange={v => setLsSeed(_lsSeed.map((x, xi) => xi === i ? { ...x, target_col: v || '' } : x))}
                          options={[{ value: '', label: '— Line column —' }, ..._bgLineCols.map(c => ({ value: c.column_code, label: c.column_label || c.column_code, hint: c.column_code }))]}
                          placeholder="— Line column —"
                        />
                        <button type="button" onClick={() => setLsSeed(_lsSeed.filter((_, xi) => xi !== i))}
                          className="text-red-500 hover:text-red-700 text-xs px-2 py-1">✕</button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <p className="text-[11px] text-amber-700">Leave Source empty to disable line loading. When Auto-on-change is picked, changing the trigger head field re-runs the load automatically.</p>
            </div>
              )
            })()}
            </>)}
          </div>
        )}

        </div>
        {/* ── end Form Definition sections wrapper ── */}

        <div className="mt-4 flex justify-end">
          <button onClick={handleSaveTable} disabled={tableMutation.isPending} className="btn-primary flex items-center gap-1.5">
            {tableMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            {isNew ? 'Create Form' : 'Update Form'}
          </button>
        </div>
        </>)}
      </div>

      {/* Columns — hidden for variant forms (they inherit base form's columns) */}
      {tableForm.base_table_code ? (
        <div className="card p-5">
          <div className="flex items-center gap-3 text-indigo-700">
            <div className="w-8 h-8 bg-indigo-100 rounded-lg flex items-center justify-center flex-shrink-0">
              <Layers className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sm font-semibold">Columns inherited from base form</p>
              <p className="text-xs text-slate-500 mt-0.5">
                This variant reuses the column schema of <span className="font-mono font-medium">{tableForm.base_table_code}</span>.
                Columns are loaded automatically at generation time — no separate column setup needed.
              </p>
            </div>
          </div>
        </div>
      ) : (
      <div className="card">
        {/* HEAD_LINES: column tab switcher */}
        {tableForm.form_type === 'HEAD_LINES' && tableSaved && (
          <div className="flex border-b border-slate-200 bg-slate-50 overflow-x-auto">
            {[
              { id: 'HEAD', label: 'Head Columns', count: columns.length, desc: 'Header-level fields' },
              ...COLLECTION_TABS.map(t => ({ id: t.code, label: t.label, count: activeColTab === t.code ? linesColumns.length : null, desc: t.kind })),
            ].map(tab => (
              <button
                key={tab.id}
                onClick={() => setActiveColTab(tab.id)}
                className={`flex items-center gap-2 px-5 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
                  activeColTab === tab.id
                    ? 'border-indigo-500 text-indigo-700 bg-white'
                    : 'border-transparent text-slate-500 hover:text-slate-700 hover:bg-slate-100'
                }`}
              >
                {tab.label}
                {tab.count != null && <span className={`text-xs px-1.5 py-0.5 rounded-full font-semibold ${
                  activeColTab === tab.id ? 'bg-indigo-100 text-indigo-600' : 'bg-slate-200 text-slate-500'
                }`}>{tab.count}</span>}
                <span className="text-xs text-slate-400 font-normal hidden sm:inline">— {tab.desc}</span>
              </button>
            ))}
          </div>
        )}

        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-700">
            {tableForm.form_type === 'HEAD_LINES'
              ? (activeColTab !== 'HEAD'
                  ? `${(COLLECTION_TABS.find(t => t.code === activeColTab) || {}).label || 'Columns'} (${linesColumns.length})`
                  : `Head Columns (${columns.length})`)
              : `Columns (${columns.length})`}
          </h2>
          <div className="flex items-center gap-2">
            {/* From Library button — blocked in TABLE-source mode */}
            <button
              onClick={() => setShowLibraryPicker(true)}
              disabled={!tableSaved || tableLoading || tableForm.source_type === 'TABLE'}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium border transition-colors ${
                (tableLoading || tableForm.source_type === 'TABLE')
                  ? 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                  : 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 disabled:opacity-40 disabled:cursor-not-allowed'
              }`}
              title={tableForm.source_type === 'TABLE'
                ? 'Not available in Table Source mode — use Import Columns in the Source Tables section above'
                : 'Add multiple fields from the Field Library'}
            >
              <BookOpen className="h-4 w-4" />
              From Library
            </button>
            <button
              onClick={() => setEditingCol(false)}
              disabled={!tableSaved}
              className="btn-primary flex items-center gap-1.5 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" /> Add Column
            </button>
          </div>
        </div>

        {!tableSaved ? (
          <p className="text-sm text-slate-400 text-center p-6">Save the table definition first to add columns.</p>
        ) : activeColumns.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm text-slate-400 mb-3">No columns yet.</p>
            <div className="flex items-center justify-center gap-3">
              <button
                onClick={() => setShowLibraryPicker(true)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
              >
                <BookOpen className="h-4 w-4" /> Add from Library
              </button>
              <span className="text-slate-300 text-xs">or</span>
              <button
                onClick={() => setEditingCol(false)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium btn-secondary"
              >
                <Plus className="h-4 w-4" /> Add Custom Column
              </button>
            </div>
          </div>
        ) : (
          <table className="min-w-full">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                <th className="px-4 py-2 text-xs font-semibold text-slate-500 text-left w-8">#</th>
                <th className="px-4 py-2 text-xs font-semibold text-slate-500 text-left">Column</th>
                <th className="px-4 py-2 text-xs font-semibold text-slate-500 text-left">Type</th>
                <th className="px-4 py-2 text-xs font-semibold text-slate-500 text-left">Reference</th>
                <th className="px-4 py-2 text-xs font-semibold text-slate-500 text-center">Required</th>
                <th className="px-4 py-2 text-xs font-semibold text-slate-500 text-center">List</th>
                <th className="px-4 py-2 text-xs font-semibold text-slate-500 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {activeColumns.map((col, idx) => (
                <tr key={col.id} className={`transition-colors hover:bg-indigo-50/60 ${idx % 2 === 0 ? 'bg-white' : 'bg-slate-100/70'}`}>
                  <td className="px-4 py-2.5 text-xs text-slate-400">
                    <div className="flex flex-col gap-0.5">
                      <button onClick={() => moveCol(idx, -1)} disabled={idx === 0} className="disabled:opacity-20">
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button onClick={() => moveCol(idx, 1)} disabled={idx === activeColumns.length - 1} className="disabled:opacity-20">
                        <ArrowDown className="h-3 w-3" />
                      </button>
                    </div>
                  </td>
                  <td className="px-4 py-2.5">
                    <p className="text-sm font-medium text-slate-800">{col.column_label}</p>
                    <p className="text-xs text-slate-400 font-mono">{col.column_code}</p>
                    {(tableForm.form_type === 'WIZARD' || tableForm.form_type === 'TABBED') && col.section_name && (() => {
                      const sn   = col.section_name
                      const step = sn.includes('||') ? sn.split('||')[0].trim() : sn.trim()
                      const sec  = sn.includes('||') ? sn.split('||').slice(1).join('||').trim() : ''
                      return (
                        <p className="text-[10px] text-indigo-500 mt-0.5 flex items-center gap-1">
                          <span className="bg-indigo-50 border border-indigo-100 px-1 py-0.5 rounded font-medium">{step}</span>
                          {sec && <span className="text-slate-400">→ {sec}</span>}
                        </p>
                      )
                    })()}
                  </td>
                  <td className="px-4 py-2.5">
                    <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded text-slate-600">{col.data_type}</code>
                  </td>
                  <td className="px-4 py-2.5">
                    {col.ref_type ? (
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${REF_BADGE[col.ref_type]}`}>
                        {col.ref_type}: {col.ref_target}
                      </span>
                    ) : <span className="text-xs text-slate-300">—</span>}
                  </td>
                  <td className="px-4 py-2.5 text-center text-xs">
                    {col.is_required ? <span className="text-red-500">✓</span> : <span className="text-slate-300">—</span>}
                  </td>
                  <td className="px-4 py-2.5 text-center text-xs">
                    {col.show_in_list ? <span className="text-green-500">✓</span> : <span className="text-slate-300">—</span>}
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center justify-end gap-1">
                      <button onClick={() => setEditingCol(col)} className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded">
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => { if (window.confirm('Delete this column?')) colDeleteMutation.mutate(col.id) }}
                        className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      )} {/* end variant ternary */}

      {/* Column Editor Modal */}
      {editingCol !== null && (
        <ColumnEditor
          column={editingCol || null}
          tableCode={tc}
          formType={tableForm.form_type}
          existingColumns={activeColumns}
          sourceType={tableForm.source_type || 'LIBRARY'}
          formSourceTables={tableForm.source_tables || []}
          onSave={handleColSave}
          onClose={() => setEditingCol(null)}
        />
      )}
      </div>{/* end main content */}

      {/* Right panel: forms built on same source tables */}
      {(tableForm.source_tables || []).length > 0 && (
        <div className="w-56 flex-shrink-0 sticky top-6 space-y-2">
          <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Forms on same tables</p>
          {(tableForm.source_tables || []).map(srcTable => {
            const linked = allTables.filter(t =>
              t.table_code !== tableForm.table_code &&
              Array.isArray(t.source_tables) && t.source_tables.includes(srcTable)
            )
            return (
              <div key={srcTable} className="rounded-lg border border-slate-200 bg-white p-2.5">
                <p className="text-[10px] font-mono text-slate-400 truncate mb-1.5" title={srcTable}>{srcTable}</p>
                {linked.length === 0 ? (
                  <p className="text-[11px] text-slate-400 italic">No other forms</p>
                ) : (
                  <ul className="space-y-1.5">
                    {linked.map(t => (
                      <li key={t.table_code}>
                        <p className="text-[11px] font-medium text-slate-700 leading-tight">{t.display_name}</p>
                        <p className="text-[10px] text-slate-400 font-mono">{t.table_code}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Library Picker Modal */}
      {showLibraryPicker && (
        <LibraryPickerModal
          fieldLibrary={fieldLibrary}
          existingColumns={activeColumns}
          onAdd={handleBulkAddFromLibrary}
          onClose={() => setShowLibraryPicker(false)}
        />
      )}

      {/* SQL Preview Modal */}
      {showSqlPreview && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl mx-4">
            <div className="flex items-center justify-between px-5 py-4 border-b">
              <h3 className="font-semibold text-slate-800">SQL Preview</h3>
              <button onClick={() => setShowSqlPreview(false)} className="text-slate-400 hover:text-slate-600">✕</button>
            </div>
            <pre className="p-5 text-xs text-slate-700 font-mono overflow-auto max-h-96 bg-slate-50">
              {sqlPreview}
            </pre>
            <div className="px-5 py-4 border-t flex justify-end">
              <button onClick={() => setShowSqlPreview(false)} className="btn-secondary">Close</button>
            </div>
          </div>
        </div>
      )}

      {/* Workflow Setup Modal */}
      {showWfModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg flex flex-col max-h-[90vh]">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl flex items-center justify-center bg-purple-100 text-purple-600">
                  <GitBranch className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-800 text-sm">Workflow Setup</h3>
                  <p className="text-xs text-slate-400">{tableForm.display_name || tableCode}</p>
                </div>
              </div>
              <button onClick={() => setShowWfModal(false)} className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 overflow-y-auto">
              <div>
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Workflow</label>
                <SearchableSelect
                  value={wfCode}
                  onChange={v => { setWfCode(v); setWfSel([]) }}
                  placeholder="— No workflow (save-only) —"
                  options={[
                    { value: '', label: '— No workflow (save-only) —' },
                    ...wfList.map(w => ({ value: w.workflow_code, label: (w.name || w.workflow_code), hint: w.workflow_code })),
                  ]}
                />
              </div>

              {wfCode && (
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">
                    Stages this form appears at
                  </label>
                  {wfActiveStages.length === 0 ? (
                    <p className="text-xs text-slate-400 italic">This workflow has no active stages yet — configure them in Workflow Designer.</p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {wfActiveStages.map(s => {
                        const on = wfSel.includes(s.stage_code)
                        const clr = s.stage_color || '#6366f1'
                        return (
                          <button key={s.stage_code} type="button" onClick={() => toggleWfStage(s.stage_code)}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all"
                            style={on
                              ? { background: clr + '18', color: clr, borderColor: clr + '55' }
                              : { background: '#f8fafc', color: '#64748b', borderColor: '#e2e8f0' }}>
                            {on ? <Check className="h-3 w-3" /> : <GitBranch className="h-3 w-3" />}
                            {s.stage_name || s.stage_code}
                          </button>
                        )
                      })}
                    </div>
                  )}
                  <p className="text-[11px] text-slate-400 mt-2">Leave all unchecked to include the form at every stage of the workflow.</p>
                </div>
              )}

              {wfCode && wfActiveStages.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Stage Roles</label>
                  <div className="space-y-2">
                    {(wfSel.length ? wfActiveStages.filter(s => wfSel.includes(s.stage_code)) : wfActiveStages).map(s => (
                      <StageRoleEditor
                        key={s.stage_code}
                        stageCode={s.stage_code}
                        stageName={s.stage_name}
                        stageColor={s.stage_color}
                        allRoles={wfAllRoles}
                      />
                    ))}
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1.5">
                    Roles are shared across all forms using these stages (same <code>cfg_stage_role</code> as the Stage Roles menu) — saved instantly.
                  </p>
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-slate-100 flex justify-end gap-2">
              <button onClick={() => setShowWfModal(false)} className="btn-secondary">Cancel</button>
              <button onClick={saveWorkflow} disabled={wfSaving}
                className="px-5 py-2 text-sm font-semibold text-white bg-purple-600 hover:bg-purple-700 rounded-lg flex items-center gap-1.5 disabled:opacity-60">
                {wfSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                Save Workflow
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
