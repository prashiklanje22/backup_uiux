import React, { useState, useEffect, useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { adminApi } from '../../core/api/adminApi'
import client from '../../core/api/client'
import { X, BookOpen, Search, Plus, Trash2 } from 'lucide-react'
import CodeGroupPicker from '../shared/CodeGroupPicker'
import SearchableSelect from '../../components/SearchableSelect'

const DATA_TYPES = [
  'VARCHAR', 'TEXT', 'INTEGER', 'NUMERIC', 'DATE', 'BOOLEAN', 'TIMESTAMP',
  'EMAIL', 'MOBILE', 'URL', 'PASSWORD', 'ENCRYPTED', 'COLOR', 'TIME', 'DATETIME', 'RANGE', 'TOGGLE', 'RADIO', 'CHECKBOX',
]
const REF_TYPES  = [
  { value: '',            label: 'No Reference (plain input)' },
  { value: 'MASTER',      label: 'Master Table (financial_years, departments…)' },
  { value: 'FORM',        label: 'Generated Form Records' },
  { value: 'STATIC',      label: 'Static Dropdown Options' },
  { value: 'API',         label: 'External API Endpoint' },
  { value: 'INTEGRATION', label: 'Integration (Internal DB / External API)' },
  { value: 'CODE_MASTER', label: 'Code Master Group (lookup data)' },
]

// ─── Static Options Row Builder ───────────────────────────────────────────────
function StaticOptionsBuilder({ rows, onChange }) {
  const addRow    = ()        => onChange([...rows, { value: '', label: '' }])
  const removeRow = (i)       => onChange(rows.filter((_, idx) => idx !== i))
  const update    = (i, k, v) => { const n = [...rows]; n[i] = { ...n[i], [k]: v }; onChange(n) }

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between mb-1">
        <label className="label mb-0">Dropdown Options</label>
        <span className="text-[10px] text-slate-400">{rows.length} option{rows.length !== 1 ? 's' : ''}</span>
      </div>

      {rows.length > 0 && (
        <div className="flex gap-2 px-1">
          <span className="flex-1 text-[10px] font-semibold text-slate-400 uppercase tracking-wide">Value (stored)</span>
          <span className="flex-1 text-[10px] font-semibold text-slate-400 uppercase tracking-wide">Label (shown)</span>
          <span className="w-6" />
        </div>
      )}

      {rows.length === 0 && (
        <div className="text-xs text-slate-400 text-center py-4 border border-dashed border-slate-200 rounded-lg">
          No options yet — click <strong>Add Option</strong> below
        </div>
      )}

      {rows.map((row, i) => (
        <div key={i} className="flex items-center gap-2">
          <input
            className="input text-xs flex-1 py-1.5"
            value={row.value}
            onChange={e => update(i, 'value', e.target.value)}
            placeholder="e.g. CAPITAL"
          />
          <input
            className="input text-xs flex-1 py-1.5"
            value={row.label}
            onChange={e => update(i, 'label', e.target.value)}
            placeholder="e.g. Capital"
          />
          <button type="button" onClick={() => removeRow(i)}
            className="text-slate-300 hover:text-red-500 transition-colors flex-shrink-0">
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}

      <button type="button" onClick={addRow}
        className="flex items-center gap-1 text-xs text-indigo-600 hover:text-indigo-800 mt-0.5 font-medium">
        <Plus className="h-3.5 w-3.5" /> Add Option
      </button>
    </div>
  )
}

const EMPTY = {
  column_code: '', column_label: '', data_type: 'VARCHAR',
  is_required: false, is_nullable: true, default_value: '',
  ref_type: '', ref_target: '', ref_filter: '', ref_display_fields: '',
  static_options: null, show_in_list: false, show_in_form: true,
  section_name: 'Details', help_text: '', order_index: 0, col_span: 2, code_snippet: '', pad_length: 0,
  is_multi_select: false,
  is_shuttle_field: false,
  lookup_limit: null,
  ui_widget: null,
  is_readonly: false,
  exclude_from_save: false,
  group_code: '', group_label: '', sub_width: 'flex-1',
  source_table: null,
}

const SUB_WIDTH_PRESETS = [
  { value: 'flex-1',  label: 'Equal share (flex)' },
  { value: '64px',    label: 'Tiny — 64 px (single letter / icon)' },
  { value: '80px',    label: 'Small — 80 px (MR. / DR.)' },
  { value: '110px',   label: 'Medium — 110 px (Father / Mother)' },
  { value: '140px',   label: 'Regular — 140 px (short select)' },
  { value: '180px',   label: 'Wide — 180 px (longer select)' },
  { value: 'custom',  label: 'Custom CSS value…' },
]

export default function ColumnEditor({ column, tableCode, formType, existingColumns, sourceType, formSourceTables, onSave, onClose }) {
  const [form, setForm] = useState<any>(EMPTY)
  const [staticRows, setStaticRows] = useState<any[]>([])   // [{value, label}] for STATIC type
  const [libraryKey, setLibraryKey] = useState('')   // reset selector after apply
  const [libSearch, setLibSearch] = useState('')
  const [srcTableSel, setSrcTableSel] = useState('') // selected source table in TABLE mode

  const isTableMode = sourceType === 'TABLE'

  const { data: masterTables = [] } = useQuery({
    queryKey: ['master-tables'],
    queryFn: adminApi.getMasterTables,
    staleTime: 10_000,
    refetchOnWindowFocus: true,
  })

  const { data: genTables = [] } = useQuery({
    queryKey: ['admin-tables'],
    queryFn: adminApi.listTables,
  })

  const { data: fieldLibrary = [] } = useQuery({
    queryKey: ['field-library-all'],
    queryFn: () => client.get('/admin/field-library').then(r => r.data),
  })

  const { data: integrations = [] } = useQuery({
    queryKey: ['integrations'],
    queryFn: () => client.get('/admin/integrations').then(r => r.data),
    enabled: form.ref_type === 'INTEGRATION',
  })

  const { data: codeGroups = [] } = useQuery({
    queryKey: ['cm-groups'],
    queryFn:  () => client.get('/code-master/groups').then(r => r.data),
    enabled:  form.ref_type === 'CODE_MASTER',
    staleTime: 30_000,
  })

  const { data: allSourceTables = [] } = useQuery({
    queryKey: ['source-tables'],
    queryFn:  adminApi.getSourceTables,
    enabled:  isTableMode,
    staleTime: 30_000,
  })
  // Filter to only source tables configured for this form (empty = show all)
  const pickableTables = (formSourceTables && formSourceTables.length > 0)
    ? allSourceTables.filter(t => formSourceTables.includes(t.table_name))
    : allSourceTables

  // Columns of currently selected source table
  const srcTableCols = allSourceTables.find(t => t.table_name === srcTableSel)?.columns || []
  const existingCodes = new Set(existingColumns.map(c => c.column_code))

  const applyFromSourceTable = (col) => {
    const label = col.column_name.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
    setForm(prev => ({
      ...prev,
      column_code:  col.column_name,
      column_label: label,
      data_type:    col.data_type,
      is_nullable:  col.is_nullable,
      source_table: srcTableSel,
    }))
  }

  const hasAutoSynced = useRef(false)

  useEffect(() => {
    hasAutoSynced.current = false
    if (column) {
      setForm({ ...EMPTY, ...column })
      setStaticRows(Array.isArray(column.static_options) ? column.static_options : [])
    } else {
      setForm({ ...EMPTY })
      setStaticRows([])
    }
    setLibraryKey('')
    setLibSearch('')
  }, [column])

  // Auto-sync ref config from library — only when column has no ref_type set yet
  useEffect(() => {
    if (!column || !fieldLibrary.length || hasAutoSynced.current) return
    if (column.ref_type) return   // admin manually set a type — don't override
    const libMatch = fieldLibrary.find(fl => fl.field_code === column.column_code)
    if (!libMatch || !libMatch.ref_type) return
    hasAutoSynced.current = true
    setForm(f => ({
      ...f,
      ref_type:           libMatch.ref_type           || f.ref_type,
      ref_target:         libMatch.ref_target         || f.ref_target,
      ref_filter:         libMatch.ref_filter         || f.ref_filter,
      ref_display_fields: libMatch.ref_display_fields || f.ref_display_fields,
    }))
    if (libMatch.ref_type === 'STATIC' && Array.isArray(libMatch.static_options)) {
      setStaticRows(libMatch.static_options)
    }
  }, [column, fieldLibrary])

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  // Full library apply (add mode) — replaces code, label, type, and ref settings
  const applyFromLibrary = (fieldCode) => {
    if (!fieldCode) return
    const f = fieldLibrary.find(fl => fl.field_code === fieldCode)
    if (!f) return
    setForm(prev => ({
      ...prev,
      column_code:        f.field_code,
      column_label:       f.field_label,
      data_type:          f.data_type,
      ref_type:           f.ref_type            || '',
      ref_target:         f.ref_target          || '',
      ref_filter:         f.ref_filter          || '',
      ref_display_fields: f.ref_display_fields  || '',
      is_required:        f.is_required,
      show_in_list:       f.show_in_list,
      show_in_form:       f.show_in_form        ?? true,
      section_name:       f.section_name        || prev.section_name,
      default_value:      f.default_value       || '',
      help_text:          f.help_text           || '',
    }))
    setLibraryKey(fieldCode)
    setStaticRows(f.ref_type === 'STATIC' && Array.isArray(f.static_options) ? f.static_options : [])
  }

  // Edit mode: apply only ref settings from library (keeps column code/label/section)
  const applyRefFromLibrary = (fieldCode) => {
    if (!fieldCode) return
    const f = fieldLibrary.find(fl => fl.field_code === fieldCode)
    if (!f) return
    setForm(prev => ({
      ...prev,
      ref_type:           f.ref_type            || '',
      ref_target:         f.ref_target          || '',
      ref_filter:         f.ref_filter          || '',
      ref_display_fields: f.ref_display_fields  || '',
      data_type:          f.data_type           || prev.data_type,
    }))
    setLibraryKey(fieldCode)
    setStaticRows(f.ref_type === 'STATIC' && Array.isArray(f.static_options) ? f.static_options : [])
  }

  const handleSave = () => {
    if (!form.column_code.trim()) return alert('Column code is required')
    if (!form.column_label.trim()) return alert('Column label is required')
    let payload: any = { ...form }
    if (form.ref_type === 'STATIC') {
      const validRows = staticRows.filter(r => r.value.trim() || r.label.trim())
      payload.static_options = validRows.length > 0 ? validRows : null
    } else {
      payload.static_options = null
    }
    if (!payload.ref_type) {
      payload.ref_type = null
      payload.ref_target = null
    }
    if (payload.ref_type === 'CODE_MASTER' && !payload.ref_target) {
      return alert('Please select a Code Master group')
    }
    onSave(payload)
  }

  // Group library fields: common fields first, then others
  const commonLib  = fieldLibrary.filter(f => f.is_common_field)
  const customLib  = fieldLibrary.filter(f => !f.is_common_field)

  // Search-filtered subsets
  const libQ = libSearch.toLowerCase().trim()
  const matchLib = (f) => !libQ ||
    f.field_label.toLowerCase().includes(libQ) ||
    f.field_code.toLowerCase().includes(libQ) ||
    (f.data_type || '').toLowerCase().includes(libQ) ||
    (f.ref_target || '').toLowerCase().includes(libQ)
  const filteredCommonLib = commonLib.filter(matchLib)
  const filteredCustomLib = customLib.filter(matchLib)
  const hasLibResults = filteredCommonLib.length > 0 || filteredCustomLib.length > 0

  return (
    <div className="fixed inset-0 bg-black/50 flex items-start justify-center z-50 overflow-y-auto pt-8 pb-8">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg mx-4">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <h2 className="font-semibold text-slate-800">
            {column ? 'Edit Column' : 'Add Column'}
          </h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">

          {/* ── Table Column Picker (TABLE-source mode, add only) ────────── */}
          {!column && isTableMode && (
            <div className="p-3 bg-purple-50 border border-purple-200 rounded-lg">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-purple-700 mb-2">
                <BookOpen className="h-3.5 w-3.5" />
                Load from Table Column
                <span className="ml-auto font-normal text-purple-400 text-[10px]">{pickableTables.length} table{pickableTables.length !== 1 ? 's' : ''}</span>
              </p>

              {/* Table selector */}
              <select
                className="input text-xs mb-2 border-purple-200 bg-white focus:border-purple-400"
                value={srcTableSel}
                onChange={e => setSrcTableSel(e.target.value)}
              >
                <option value="">— Select a table —</option>
                {pickableTables.map(t => (
                  <option key={t.table_name} value={t.table_name}>
                    {t.table_name} ({t.columns.length} cols)
                  </option>
                ))}
              </select>

              {/* Column list */}
              {srcTableSel && (
                <div className="max-h-44 overflow-y-auto rounded-lg border border-purple-200 bg-white divide-y divide-slate-100">
                  {srcTableCols.length === 0 && (
                    <p className="text-xs text-slate-400 text-center py-4">No columns found</p>
                  )}
                  {srcTableCols.map(col => {
                    const alreadyAdded = existingCodes.has(col.column_name)
                    return (
                      <button
                        key={col.column_name}
                        type="button"
                        disabled={alreadyAdded}
                        onClick={() => applyFromSourceTable(col)}
                        className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 transition-colors ${
                          alreadyAdded
                            ? 'opacity-40 cursor-not-allowed bg-slate-50'
                            : 'hover:bg-purple-50'
                        } ${form.column_code === col.column_name ? 'bg-purple-50 border-l-2 border-l-purple-500' : ''}`}
                      >
                        <span className="font-mono text-slate-800 truncate">{col.column_name}</span>
                        <div className="flex items-center gap-1.5 flex-shrink-0">
                          <span className="text-slate-400 text-[10px]">{col.data_type}</span>
                          {alreadyAdded && <span className="text-[9px] text-green-600 font-semibold">ADDED</span>}
                        </div>
                      </button>
                    )
                  })}
                </div>
              )}

              {form.column_code && form.source_table && (
                <p className="text-[10px] text-purple-500 mt-1.5">
                  ✓ Column mapped from <span className="font-mono">{form.source_table}</span> — adjust label or ref below before saving.
                </p>
              )}
            </div>
          )}

          {/* ── Field Library Picker (LIBRARY-source mode, add only) ────────── */}
          {!column && !isTableMode && fieldLibrary.length > 0 && (
            <div className="p-3 bg-indigo-50 border border-indigo-200 rounded-lg">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-indigo-700 mb-2">
                <BookOpen className="h-3.5 w-3.5" />
                Load from Field Library
                <span className="ml-auto font-normal text-indigo-400 text-[10px]">{fieldLibrary.length} fields</span>
              </p>

              {/* Search input */}
              <div className="relative mb-2">
                <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-indigo-400 pointer-events-none" />
                <input
                  className="input text-sm pl-8 bg-white border-indigo-200 focus:border-indigo-400"
                  placeholder="Search by name, type, target…"
                  value={libSearch}
                  onChange={e => setLibSearch(e.target.value)}
                />
                {libSearch && (
                  <button
                    type="button"
                    onClick={() => setLibSearch('')}
                    className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {/* Scrollable results */}
              <div className="max-h-44 overflow-y-auto rounded-lg border border-indigo-200 bg-white divide-y divide-slate-100">
                {filteredCommonLib.length > 0 && (
                  <>
                    <div className="px-3 py-1 bg-amber-50 border-b border-amber-100">
                      <span className="text-[10px] font-bold text-amber-600 uppercase tracking-wider">⭐ Common Fields</span>
                    </div>
                    {filteredCommonLib.map(f => (
                      <button
                        key={f.field_code}
                        type="button"
                        onClick={() => { applyFromLibrary(f.field_code); setLibSearch('') }}
                        className={`w-full text-left px-3 py-2 text-xs transition-colors flex items-center justify-between gap-2
                          ${libraryKey === f.field_code
                            ? 'bg-indigo-50 border-l-2 border-l-indigo-500'
                            : 'hover:bg-slate-50'}`}
                      >
                        <span className="font-medium text-slate-800 truncate">{f.field_label}</span>
                        <span className="text-slate-400 font-mono text-[10px] flex-shrink-0">
                          {f.ref_type ? `${f.ref_type}→${f.ref_target}` : f.data_type}
                        </span>
                      </button>
                    ))}
                  </>
                )}
                {filteredCustomLib.length > 0 && (
                  <>
                    <div className="px-3 py-1 bg-slate-50 border-b border-slate-100">
                      <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Custom Fields</span>
                    </div>
                    {filteredCustomLib.map(f => (
                      <button
                        key={f.field_code}
                        type="button"
                        onClick={() => { applyFromLibrary(f.field_code); setLibSearch('') }}
                        className={`w-full text-left px-3 py-2 text-xs transition-colors flex items-center justify-between gap-2
                          ${libraryKey === f.field_code
                            ? 'bg-indigo-50 border-l-2 border-l-indigo-500'
                            : 'hover:bg-slate-50'}`}
                      >
                        <span className="font-medium text-slate-800 truncate">{f.field_label}</span>
                        <span className="text-slate-400 font-mono text-[10px] flex-shrink-0">
                          {f.ref_type ? `${f.ref_type}→${f.ref_target}` : f.data_type}
                        </span>
                      </button>
                    ))}
                  </>
                )}
                {!hasLibResults && (
                  <div className="px-3 py-5 text-xs text-slate-400 text-center">
                    No fields match <strong>"{libSearch}"</strong>
                  </div>
                )}
              </div>

              {libraryKey && (
                <p className="text-[10px] text-indigo-500 mt-1.5 flex items-center gap-1">
                  ✓ Blueprint applied — edit any field below before saving.
                </p>
              )}
            </div>
          )}

          {/* Edit mode: library sync still available in both modes */}
          {column && !isTableMode && fieldLibrary.length > 0 && (
            <div className="p-3 bg-indigo-50 border border-indigo-200 rounded-lg">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-indigo-700 mb-2">
                <BookOpen className="h-3.5 w-3.5" />
                Sync from Field Library
                <span className="ml-auto font-normal text-indigo-400 text-[10px]">{fieldLibrary.length} fields</span>
              </p>
              <p className="text-[10px] text-indigo-500 mb-2">Clicking a field updates the reference settings only — code and label stay unchanged.</p>
              <div className="relative mb-2">
                <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-indigo-400 pointer-events-none" />
                <input
                  className="input text-sm pl-8 bg-white border-indigo-200 focus:border-indigo-400"
                  placeholder="Search by name, type, target…"
                  value={libSearch}
                  onChange={e => setLibSearch(e.target.value)}
                />
                {libSearch && (
                  <button type="button" onClick={() => setLibSearch('')}
                    className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600">
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <div className="max-h-44 overflow-y-auto rounded-lg border border-indigo-200 bg-white divide-y divide-slate-100">
                {filteredCommonLib.map(f => (
                  <button key={f.field_code} type="button"
                    onClick={() => { applyRefFromLibrary(f.field_code); setLibSearch('') }}
                    className={`w-full text-left px-3 py-2 text-xs transition-colors flex items-center justify-between gap-2 ${libraryKey === f.field_code ? 'bg-indigo-50 border-l-2 border-l-indigo-500' : 'hover:bg-slate-50'}`}>
                    <span className="font-medium text-slate-800 truncate">{f.field_label}</span>
                    <span className="text-slate-400 font-mono text-[10px] flex-shrink-0">{f.ref_type ? `${f.ref_type}→${f.ref_target}` : f.data_type}</span>
                  </button>
                ))}
                {filteredCustomLib.map(f => (
                  <button key={f.field_code} type="button"
                    onClick={() => { applyRefFromLibrary(f.field_code); setLibSearch('') }}
                    className={`w-full text-left px-3 py-2 text-xs transition-colors flex items-center justify-between gap-2 ${libraryKey === f.field_code ? 'bg-indigo-50 border-l-2 border-l-indigo-500' : 'hover:bg-slate-50'}`}>
                    <span className="font-medium text-slate-800 truncate">{f.field_label}</span>
                    <span className="text-slate-400 font-mono text-[10px] flex-shrink-0">{f.ref_type ? `${f.ref_type}→${f.ref_target}` : f.data_type}</span>
                  </button>
                ))}
                {!hasLibResults && (
                  <div className="px-3 py-5 text-xs text-slate-400 text-center">No fields match <strong>"{libSearch}"</strong></div>
                )}
              </div>
            </div>
          )}

          {/* ── Column Code + Label ─────────────────────────────────────── */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Column Code *</label>
              <input
                className="input"
                value={form.column_code}
                onChange={e => set('column_code', e.target.value.toLowerCase().replace(/\s+/g, '_'))}
                placeholder="e.g. financial_year_id"
              />
              <p className="text-xs text-slate-400 mt-0.5">snake_case, no spaces</p>
            </div>
            <div>
              <label className="label">Label *</label>
              <input
                className="input"
                value={form.column_label}
                onChange={e => set('column_label', e.target.value)}
                placeholder="e.g. Financial Year"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Data Type</label>
              <SearchableSelect
                value={form.data_type}
                onChange={v => set('data_type', v)}
                options={DATA_TYPES.map(t => ({ value: t, label: t }))}
                placeholder="Select data type…"
              />
            </div>
            <div>
                <label className="label">Section Name</label>
                <input
                  className="input"
                  value={form.section_name || ''}
                  onChange={e => set('section_name', e.target.value)}
                  placeholder="Details"
                />
              </div>
          </div>

          {/* Zero-pad length — for numeric code fields (major head 4-digit, minor 2, etc.) */}
          <div>
            <label className="label">
              Zero-Pad Length
              <span className="ml-2 text-[10px] font-normal text-slate-400">
                (auto-pads digits on blur — e.g. 5 → 0005 when set to 4). Leave 0 to disable.
              </span>
            </label>
            <input
              type="number" min={0} max={12} step={1}
              className="input w-32"
              value={form.pad_length ?? 0}
              onChange={e => set('pad_length', Math.max(0, Math.min(12, parseInt(e.target.value || '0'))))}
            />
          </div>

          {/* Reference Type */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="label mb-0">Reference / Source</label>
              {column && fieldLibrary.find(fl => fl.field_code === form.column_code) && (
                <button
                  type="button"
                  onClick={() => applyRefFromLibrary(form.column_code)}
                  className="text-xs text-indigo-600 hover:text-indigo-800 font-semibold flex items-center gap-1"
                >
                  ↺ Reset to Library
                </button>
              )}
            </div>
            <select className="input" value={form.ref_type || ''} onChange={e => {
              set('ref_type', e.target.value)
              if (e.target.value !== form.ref_type) set('ref_target', '')
            }}>
              {REF_TYPES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
          </div>

          {form.ref_type === 'MASTER' && (
            <div>
              <label className="label">Master Table</label>
              <SearchableSelect
                value={form.ref_target || ''}
                onChange={v => set('ref_target', v || '')}
                options={[
                  { value: '', label: '— Select —' },
                  ...masterTables.map(m => ({ value: m.code, label: `${m.name} (${m.code})`, hint: m.group })),
                ]}
                placeholder="Search masters…"
              />
            </div>
          )}

          {form.ref_type === 'FORM' && (
            <div className="space-y-3">
              <div>
                <label className="label">Target Form</label>
                <SearchableSelect
                  value={form.ref_target || ''}
                  onChange={v => set('ref_target', v || '')}
                  options={[
                    { value: '', label: '— Select Form —' },
                    ...genTables.filter(t => t.table_code !== tableCode).map(t => ({
                      value: t.table_code,
                      label: `${t.display_name} (${t.table_code})`,
                      hint: t.module_code,
                    })),
                  ]}
                  placeholder="Search forms…"
                />
              </div>
              <div>
                <label className="label">Status Filter</label>
                <input
                  className="input"
                  value={form.ref_filter || ''}
                  onChange={e => set('ref_filter', e.target.value)}
                  placeholder="e.g. APPROVED"
                />
              </div>
              <div>
                <label className="label">Display Fields</label>
                <input
                  className="input"
                  value={form.ref_display_fields || ''}
                  onChange={e => set('ref_display_fields', e.target.value)}
                  placeholder="e.g. record_number,amount"
                />
              </div>
            </div>
          )}

          {(form.ref_type === 'STATIC' || form.data_type === 'RADIO') && (() => {
            // Check if there's a matching library field with options we can sync from
            const libMatch = fieldLibrary.find(
              fl => fl.field_code === form.column_code && fl.ref_type === 'STATIC' && Array.isArray(fl.static_options) && fl.static_options.length > 0
            )
            const canSync = libMatch && staticRows.length === 0
            return (
              <div className="p-3 bg-violet-50 border border-violet-200 rounded-lg space-y-2">
                {canSync && (
                  <div className="flex items-center justify-between bg-violet-100 border border-violet-300 rounded-lg px-3 py-2">
                    <p className="text-xs text-violet-700">
                      <span className="font-semibold">Field Library</span> has {libMatch.static_options.length} options for this field
                    </p>
                    <button
                      type="button"
                      onClick={() => setStaticRows(libMatch.static_options)}
                      className="text-xs font-semibold text-violet-700 hover:text-violet-900 bg-white border border-violet-300 px-2 py-1 rounded"
                    >
                      Sync from library
                    </button>
                  </div>
                )}
                <StaticOptionsBuilder rows={staticRows} onChange={setStaticRows} />
              </div>
            )
          })()}

          {form.ref_type === 'API' && (() => {
            const isExternal = (form.ref_target || '').startsWith('http')
            return (
              <div className="space-y-3 p-3 bg-teal-50 border border-teal-200 rounded-lg">
                <p className="text-xs font-semibold text-teal-700">API Endpoint Configuration</p>

                {/* Internal / External toggle */}
                <div className="flex gap-5">
                  <label className="flex items-center gap-1.5 text-sm cursor-pointer">
                    <input
                      type="radio"
                      className="text-teal-600"
                      checked={!isExternal}
                      onChange={() => { if (isExternal) set('ref_target', '') }}
                    />
                    <span className="font-medium text-slate-700">Internal</span>
                    <span className="text-xs text-slate-400">same server</span>
                  </label>
                  <label className="flex items-center gap-1.5 text-sm cursor-pointer">
                    <input
                      type="radio"
                      className="text-teal-600"
                      checked={isExternal}
                      onChange={() => { if (!isExternal) set('ref_target', 'https://') }}
                    />
                    <span className="font-medium text-slate-700">External</span>
                    <span className="text-xs text-slate-400">third-party URL</span>
                  </label>
                </div>

                <div>
                  <label className="label">API URL</label>
                  <input
                    className="input font-mono text-sm"
                    value={form.ref_target || ''}
                    onChange={e => set('ref_target', e.target.value)}
                    placeholder={isExternal ? 'https://api.example.com/v1/options' : '/api/departments'}
                  />
                  <p className="text-[10px] text-slate-400 mt-0.5">
                    {isExternal
                      ? 'Full external URL — called from the browser directly'
                      : 'Relative path on this server — e.g. /api/financial-years'}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="label">Value Key</label>
                    <input
                      className="input font-mono text-sm"
                      value={form.ref_filter || ''}
                      onChange={e => set('ref_filter', e.target.value)}
                      placeholder="e.g. id"
                    />
                    <p className="text-[10px] text-slate-400 mt-0.5">JSON field used as option value</p>
                  </div>
                  <div>
                    <label className="label">Label Key</label>
                    <input
                      className="input font-mono text-sm"
                      value={form.ref_display_fields || ''}
                      onChange={e => set('ref_display_fields', e.target.value)}
                      placeholder="e.g. name"
                    />
                    <p className="text-[10px] text-slate-400 mt-0.5">JSON field shown as option label</p>
                  </div>
                </div>
              </div>
            )
          })()}

          {form.ref_type === 'INTEGRATION' && (() => {
            return (
              <div className="space-y-3 p-3 bg-violet-50 border border-violet-200 rounded-lg">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-violet-700">Integration Configuration</p>
                </div>
                <div>
                  <label className="label">Integration</label>
                  <select
                    className="input"
                    value={form.ref_target || ''}
                    onChange={e => set('ref_target', e.target.value)}
                  >
                    <option value="">— Select integration —</option>
                    {integrations.filter(i => i.is_active).map(i => (
                      <option key={i.name} value={i.name}>
                        {i.display_name} ({i.integration_type === 'INTERNAL' ? 'Internal DB' : 'External API'})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="label">Value Key</label>
                    <input
                      className="input font-mono text-sm"
                      value={form.ref_filter || ''}
                      onChange={e => set('ref_filter', e.target.value)}
                      placeholder="e.g. id"
                    />
                    <p className="text-[10px] text-slate-400 mt-0.5">Field stored as the value</p>
                  </div>
                  <div>
                    <label className="label">Label Key</label>
                    <input
                      className="input font-mono text-sm"
                      value={form.ref_display_fields || ''}
                      onChange={e => set('ref_display_fields', e.target.value)}
                      placeholder="e.g. name"
                    />
                    <p className="text-[10px] text-slate-400 mt-0.5">Field shown in the dropdown</p>
                  </div>
                </div>
                {form.ref_target && (
                  <p className="text-[10px] text-violet-600 bg-violet-100 rounded px-2 py-1 font-mono">
                    GET /api/integrations/run/{form.ref_target}
                  </p>
                )}
              </div>
            )
          })()}

          {form.ref_type === 'CODE_MASTER' && (
            <div className="p-3 rounded-lg space-y-2" style={{ background: '#eef2ff', border: '1px solid #c7d2fe' }}>
              <p className="text-xs font-semibold" style={{ color: '#4338ca' }}>Code Master Group</p>
              <CodeGroupPicker
                groups={codeGroups}
                value={form.ref_target || ''}
                onChange={v => set('ref_target', v)}
              />
            </div>
          )}

          {/* Flags */}
          <div className="flex flex-wrap gap-4">
            <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input type="checkbox" checked={form.is_required} onChange={e => set('is_required', e.target.checked)} className="h-4 w-4 text-indigo-600" />
              Required
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input type="checkbox" checked={!!form.is_readonly} onChange={e => set('is_readonly', e.target.checked)} className="h-4 w-4 text-amber-500" />
              <span className={form.is_readonly ? 'text-amber-700 font-medium' : ''}>Read Only</span>
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer" title="Value is excluded from the save payload — field is display-only and nothing is written to the database">
              <input type="checkbox" checked={!!form.exclude_from_save} onChange={e => set('exclude_from_save', e.target.checked)} className="h-4 w-4 text-rose-500" />
              <span className={form.exclude_from_save ? 'text-rose-700 font-medium' : ''}>Exclude from Save</span>
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input type="checkbox" checked={form.show_in_list} onChange={e => set('show_in_list', e.target.checked)} className="h-4 w-4 text-indigo-600" />
              Show in List
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input type="checkbox" checked={form.show_in_form} onChange={e => set('show_in_form', e.target.checked)} className="h-4 w-4 text-indigo-600" />
              Show in Form
            </label>
            {form.ref_type && (
              <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input type="checkbox" checked={!!form.is_multi_select} onChange={e => { set('is_multi_select', e.target.checked); if (!e.target.checked) set('is_shuttle_field', false) }} className="h-4 w-4 text-indigo-600" />
                Multi-select
              </label>
            )}
            {form.ref_type && form.is_multi_select && formType === 'SHUTTLE' && (
              <label className="flex items-center gap-2 text-sm text-indigo-700 cursor-pointer font-medium" title="Only one column per form can be the shuttle widget. Others with multi-select render as chip tags.">
                <input type="checkbox" checked={!!form.is_shuttle_field} onChange={e => set('is_shuttle_field', e.target.checked)} className="h-4 w-4 text-indigo-600" />
                Shuttle widget ↔
              </label>
            )}
          </div>

          {form.ref_type && (
            <div className="flex items-center gap-3">
              <label className="label whitespace-nowrap mb-0">Lookup limit</label>
              <input
                type="number"
                min={1}
                step={10}
                placeholder="blank = no limit"
                className="input w-28"
                value={form.lookup_limit ?? ''}
                onChange={e => set('lookup_limit', e.target.value === '' ? null : parseInt(e.target.value, 10))}
              />
              <span className="text-xs text-slate-400">max records shown in dropdown (blank = no limit)</span>
            </div>
          )}


          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Default Value</label>
              <input className="input" value={form.default_value || ''} onChange={e => set('default_value', e.target.value)} />
            </div>
            <div>
              <label className="label">Order Index</label>
              <input type="number" className="input" value={form.order_index} onChange={e => set('order_index', parseInt(e.target.value) || 0)} />
            </div>
          </div>

          <div>
            <label className="label">Help Text</label>
            <input className="input" value={form.help_text || ''} onChange={e => set('help_text', e.target.value)} placeholder="Optional hint shown below field" />
          </div>

          {/* ── Composite / Grouped sub-field ─────────────────────────────── */}
          <div className="p-3 rounded-lg border border-slate-200 bg-slate-50 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-700">Composite Group <span className="font-normal text-slate-400">(optional — groups sub-fields side-by-side)</span></p>
              {form.group_code && (
                <button type="button" onClick={() => { set('group_code', ''); set('group_label', ''); set('sub_width', 'flex-1') }}
                  className="text-[10px] text-red-500 hover:text-red-700 font-medium">Remove from group</button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="label">Group Code</label>
                <input
                  className="input text-xs"
                  value={form.group_code || ''}
                  onChange={e => set('group_code', e.target.value.toLowerCase().replace(/\s+/g, '_'))}
                  placeholder="e.g. father_name"
                />
                <p className="text-[10px] text-slate-400 mt-0.5">Same code = same row</p>
              </div>
              <div>
                <label className="label">Group Label <span className="font-normal text-slate-400">(set once)</span></label>
                <input
                  className="input text-xs"
                  value={form.group_label || ''}
                  onChange={e => set('group_label', e.target.value)}
                  placeholder="e.g. Father's Name or Spouse Name"
                  disabled={!form.group_code}
                />
              </div>
            </div>
            {form.group_code && (
              <div>
                <label className="label">Sub-field Width</label>
                <div className="flex gap-2">
                  <select
                    className="input text-xs flex-1"
                    value={SUB_WIDTH_PRESETS.find(p => p.value === (form.sub_width || 'flex-1')) ? (form.sub_width || 'flex-1') : 'custom'}
                    onChange={e => { if (e.target.value !== 'custom') set('sub_width', e.target.value) }}
                  >
                    {SUB_WIDTH_PRESETS.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
                  </select>
                  {!SUB_WIDTH_PRESETS.find(p => p.value === (form.sub_width || 'flex-1') && p.value !== 'custom') && (
                    <input
                      className="input text-xs w-28"
                      value={form.sub_width || ''}
                      onChange={e => set('sub_width', e.target.value)}
                      placeholder="e.g. 100px"
                    />
                  )}
                </div>
                <p className="text-[10px] text-slate-400 mt-0.5">Width of this sub-field within the group row. Use flex-1 for equal share.</p>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex gap-2 justify-end px-5 py-4 border-t border-slate-200">
          <button onClick={onClose} className="btn-secondary">Cancel</button>
          <button onClick={handleSave} className="btn-primary">
            {column ? 'Update Column' : 'Add Column'}
          </button>
        </div>
      </div>
    </div>
  )
}
