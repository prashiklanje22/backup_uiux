/**
 * CustomMasterPage — full-page CRUD for an admin-created custom master.
 * Route: /admin/masters/custom/:masterCode
 *
 * Features:
 *  • Displays all records including extra columns
 *  • "Manage Columns" panel (superuser) — add / delete extra columns via DDL
 *    - Supports DEFAULT value, COMMENT ON COLUMN, FOREIGN KEY constraint
 *  • Dynamic Add/Edit modal that renders extra fields based on column definitions
 */
import React, { useState, useMemo, useEffect } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { customMasterApi } from '../../core/api/customMasterApi'
import { masterCrudApi } from '../../core/api/masterCrudApi'
import SearchableSelect from '../../components/SearchableSelect'
import CodeGroupPicker from '../shared/CodeGroupPicker'
import { useAuth } from '../../core/auth/AuthContext'
import {
  Plus, Edit2, Trash2, X, Loader2, ArrowLeft,
  CheckCircle, XCircle, Database, Settings2, AlertTriangle, Link2,
} from 'lucide-react'


// ─── Column type config ───────────────────────────────────────────────────────

const COL_TYPES = [
  { value: 'TEXT',    label: 'Text',     hint: 'VARCHAR(500)' },
  { value: 'INTEGER', label: 'Integer',  hint: 'Whole number' },
  { value: 'DECIMAL', label: 'Decimal',  hint: 'NUMERIC(18,4)' },
  { value: 'DATE',    label: 'Date',     hint: 'YYYY-MM-DD' },
  { value: 'BOOLEAN', label: 'Yes / No', hint: 'Checkbox' },
  { value: 'SELECT',  label: 'Dropdown', hint: 'Fixed options' },
  { value: 'CODE_MASTER', label: 'Code Master', hint: 'From a code group' },
]

// Built-in master tables available as FK targets
const BUILTIN_FK_TABLES = [
  { code: 'financial_years', name: 'Financial Years' },
  { code: 'departments',     name: 'Departments' },
  { code: 'budget_heads',    name: 'Budget Heads' },
  { code: 'offices',         name: 'Offices' },
]

const EMPTY_ADD_FORM = {
  column_code: '', column_label: '', column_type: 'TEXT',
  is_required: false, select_options: '', order_index: 0,
  default_value: '',
  column_comment: '',
  is_foreign_key: false,
  fk_ref_table: '', fk_ref_column: 'id',
}


// ─── Column Manager panel ─────────────────────────────────────────────────────

function ColumnManager({ masterCode, columns, isLoading, customMasters, onClose }) {
  const qc = useQueryClient()
  const [showAdd, setShowAdd]         = useState(false)
  const [dropConfirm, setDropConfirm] = useState<any>(null)
  const [addForm, setAddForm]         = useState(EMPTY_ADD_FORM)
  const setA = (k, v) => setAddForm(p => ({ ...p, [k]: v }))

  // Code Master groups — for the CODE_MASTER column picker
  const { data: codeGroups = [] } = useQuery({
    queryKey: ['code-master-groups'],
    queryFn:  () => masterCrudApi.listCodeMasterGroups(),
    enabled:  addForm.column_type === 'CODE_MASTER',
    staleTime: 120_000,
  })

  // Fetch columns of the selected FK reference table
  const { data: refCols = [], isFetching: refColsFetching } = useQuery({
    queryKey: ['table-columns', addForm.fk_ref_table],
    queryFn:  () => customMasterApi.getTableColumns(addForm.fk_ref_table),
    enabled:  addForm.is_foreign_key && !!addForm.fk_ref_table,
    staleTime: 60_000,
  })

  const handleFkTableChange = (table) => {
    setAddForm(p => ({ ...p, fk_ref_table: table, fk_ref_column: '' }))
  }

  const addMutation = useMutation({
    mutationFn: (data: any) => customMasterApi.addColumn(masterCode, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['custom-columns', masterCode] })
      qc.invalidateQueries({ queryKey: ['custom-records', masterCode] })
      setShowAdd(false)
      setAddForm(EMPTY_ADD_FORM)
    },
    onError: (e: any) => alert(e.response?.data?.detail || 'Add failed'),
  })

  const dropMutation = useMutation({
    mutationFn: (colCode: any) => customMasterApi.dropColumn(masterCode, colCode),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['custom-columns', masterCode] })
      qc.invalidateQueries({ queryKey: ['custom-records', masterCode] })
      setDropConfirm(null)
    },
    onError: (e: any) => alert(e.response?.data?.detail || 'Drop failed'),
  })

  // When FK is toggled on, force column_type to INTEGER and reset ref fields
  const toggleFK = (checked) => {
    setAddForm(p => ({
      ...p,
      is_foreign_key: checked,
      column_type:    checked ? 'INTEGER' : p.column_type,
      fk_ref_table:  checked ? p.fk_ref_table : '',
      fk_ref_column: '',
    }))
  }

  const handleAddSubmit = (e) => {
    e.preventDefault()
    const data: any = {
      ...addForm,
      order_index:    Number(addForm.order_index),
      default_value:  addForm.default_value.trim()  || null,
      column_comment: addForm.column_comment.trim() || null,
      fk_ref_table:   addForm.is_foreign_key ? addForm.fk_ref_table  : null,
      fk_ref_column:  addForm.is_foreign_key ? (addForm.fk_ref_column || 'id') : 'id',
    }

    if (data.is_foreign_key) {
      if (!data.fk_ref_table) { alert('Please select a reference table for the foreign key.'); return }
      data.column_type  = 'INTEGER'
      data.select_options = null
    } else if (data.column_type === 'CODE_MASTER') {
      // select_options holds the chosen code sub-group id
      if (!addForm.select_options) { alert('Please select a Code Master group.'); return }
      data.select_options = String(addForm.select_options)
    } else if (data.column_type === 'SELECT' && addForm.select_options.trim()) {
      try {
        JSON.parse(addForm.select_options)
        data.select_options = addForm.select_options
      } catch {
        const opts = addForm.select_options.split(',').map(s => s.trim()).filter(Boolean)
        data.select_options = JSON.stringify(opts.map(o => ({ value: o, label: o })))
      }
    } else {
      data.select_options = null
    }

    addMutation.mutate(data)
  }

  // Custom masters that can be FK targets (all, including self — for hierarchies)
  const customFkTargets = customMasters || []

  return (
    <div className="fixed inset-0 bg-black/50 flex items-start justify-center z-50 overflow-y-auto pt-10 pb-10">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl mx-4">

        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div className="flex items-start gap-3">
            <Settings2 className="h-5 w-5 text-indigo-500 mt-0.5 flex-shrink-0" />
            <div>
              <h3 className="font-semibold text-slate-800">Manage Columns</h3>
              <div className="flex items-center gap-2 mt-1">
                <span className="text-sm text-slate-500">
                  {customMasters.find(m => m.master_code === masterCode)?.master_name || masterCode}
                </span>
                <div className="flex items-center gap-1.5 px-2 py-0.5 bg-indigo-50 border border-indigo-200 rounded">
                  <Database className="h-3 w-3 text-indigo-400 flex-shrink-0" />
                  <span className="text-[10px] text-indigo-400 font-semibold uppercase tracking-wider">Table</span>
                  <span className="text-[11px] font-mono font-semibold text-indigo-700">
                    master_{masterCode}
                  </span>
                </div>
              </div>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">

          {/* Info banner */}
          <div className="bg-blue-50 border border-blue-200 rounded-lg px-4 py-3 text-sm text-blue-700">
            System columns (<code>code</code>, <code>name</code>, <code>description</code>, <code>is_active</code>) are always present.
            Extra columns below are added/dropped via <strong>ALTER TABLE</strong>.
          </div>

          {/* Existing extra columns */}
          <div>
            <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">Extra Columns</p>
            {isLoading ? (
              <div className="flex items-center gap-2 text-slate-400 text-sm py-4">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading…
              </div>
            ) : columns.length === 0 ? (
              <p className="text-sm text-slate-400 py-3">No extra columns yet.</p>
            ) : (
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <table className="min-w-full">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200">
                      <th className="px-4 py-2.5 text-xs font-semibold text-slate-500 text-left">Column</th>
                      <th className="px-4 py-2.5 text-xs font-semibold text-slate-500 text-left">Label / Comment</th>
                      <th className="px-4 py-2.5 text-xs font-semibold text-slate-500 text-left">Type / Default</th>
                      <th className="px-4 py-2.5 text-xs font-semibold text-slate-500 text-center">Req.</th>
                      <th className="px-4 py-2.5 text-xs font-semibold text-slate-500 text-right">Drop</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {columns.map(col => (
                      <tr key={col.column_code} className="hover:bg-slate-50">
                        {/* Column code + FK hint */}
                        <td className="px-4 py-2.5">
                          <span className="text-sm font-mono text-slate-600">{col.column_code}</span>
                          {col.is_foreign_key && (
                            <div className="flex items-center gap-1 mt-0.5">
                              <Link2 className="h-3 w-3 text-amber-500" />
                              <span className="text-[10px] text-amber-600 font-mono">
                                → {col.fk_ref_table}.{col.fk_ref_column || 'id'}
                              </span>
                            </div>
                          )}
                        </td>
                        {/* Label + comment */}
                        <td className="px-4 py-2.5">
                          <span className="text-sm text-slate-700">{col.column_label}</span>
                          {col.column_comment && (
                            <p className="text-[10px] text-slate-400 italic mt-0.5 truncate max-w-[160px]" title={col.column_comment}>
                              {col.column_comment}
                            </p>
                          )}
                        </td>
                        {/* Type + default */}
                        <td className="px-4 py-2.5">
                          <span className="text-xs px-2 py-0.5 bg-indigo-50 text-indigo-700 rounded font-medium">
                            {col.column_type}
                          </span>
                          {col.default_value && (
                            <p className="text-[10px] text-slate-400 mt-0.5 font-mono">
                              DEF: {col.default_value}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-center">
                          {col.is_required
                            ? <CheckCircle className="h-4 w-4 text-green-600 mx-auto" />
                            : <XCircle    className="h-4 w-4 text-slate-300 mx-auto" />}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <button
                            onClick={() => setDropConfirm(col)}
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
                            title="Drop column"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* ── Add column form ──────────────────────────────────────────────── */}
          {showAdd ? (
            <form onSubmit={handleAddSubmit} className="border border-indigo-200 rounded-lg p-4 bg-indigo-50 space-y-4">
              <p className="text-sm font-semibold text-indigo-800">Add New Column</p>

              {/* Row 1: Code + Label */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Column Code <span className="text-red-500">*</span></label>
                  <input className="input font-mono text-sm" value={addForm.column_code}
                    onChange={e => setA('column_code', e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_'))}
                    placeholder="vendor_type" required />
                  <p className="text-[10px] text-slate-400 mt-0.5">Lowercase, underscores only</p>
                </div>
                <div>
                  <label className="label">Label <span className="text-red-500">*</span></label>
                  <input className="input text-sm" value={addForm.column_label}
                    onChange={e => setA('column_label', e.target.value)}
                    placeholder="Vendor Type" required />
                </div>
              </div>

              {/* Row 2: Type + Order + Required */}
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="label">Type</label>
                  <select
                    className="input text-sm disabled:bg-slate-100 disabled:text-slate-400"
                    value={addForm.is_foreign_key ? 'INTEGER' : addForm.column_type}
                    disabled={addForm.is_foreign_key}
                    onChange={e => setA('column_type', e.target.value)}
                  >
                    {COL_TYPES.map(t => (
                      <option key={t.value} value={t.value}>{t.label}</option>
                    ))}
                  </select>
                  {addForm.is_foreign_key && (
                    <p className="text-[10px] text-amber-600 mt-0.5">Forced to INTEGER (FK)</p>
                  )}
                </div>
                <div>
                  <label className="label">Order</label>
                  <input type="number" className="input text-sm" value={addForm.order_index}
                    onChange={e => setA('order_index', e.target.value)} min={0} />
                </div>
                <div className="flex items-end pb-1">
                  <label className="flex items-center gap-2 cursor-pointer text-sm">
                    <input type="checkbox" checked={addForm.is_required}
                      onChange={e => setA('is_required', e.target.checked)}
                      className="h-4 w-4 rounded text-indigo-600" />
                    Required
                  </label>
                </div>
              </div>

              {/* ── Foreign Key section ────────────────────────────────────── */}
              <div className="border border-amber-200 rounded-lg p-3 bg-amber-50 space-y-3">
                <label className="flex items-center gap-2 cursor-pointer text-sm font-medium text-amber-800">
                  <input type="checkbox" checked={addForm.is_foreign_key}
                    onChange={e => toggleFK(e.target.checked)}
                    className="h-4 w-4 rounded text-amber-600" />
                  <Link2 className="h-3.5 w-3.5 text-amber-600" />
                  Make this a Foreign Key column
                </label>
                {addForm.is_foreign_key && (
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="label text-xs">Reference Table <span className="text-red-500">*</span></label>
                      <select className="input text-sm" value={addForm.fk_ref_table}
                        onChange={e => handleFkTableChange(e.target.value)}
                        required={addForm.is_foreign_key}>
                        <option value="">— Select table —</option>
                        <optgroup label="Built-in Masters">
                          {BUILTIN_FK_TABLES.map(t => (
                            <option key={t.code} value={t.code}>
                              {t.name} ({t.code})
                            </option>
                          ))}
                        </optgroup>
                        {customFkTargets.length > 0 && (
                          <optgroup label="Custom Masters">
                            {customFkTargets.map(m => (
                              <option key={m.master_code} value={m.table_name}>
                                {m.master_name} ({m.table_name})
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </select>
                    </div>
                    <div>
                      <label className="label text-xs">
                        Reference Column <span className="text-red-500">*</span>
                        {refColsFetching && <Loader2 className="h-3 w-3 animate-spin inline ml-1 text-slate-400" />}
                      </label>
                      <select
                        className="input text-sm font-mono disabled:bg-slate-100 disabled:text-slate-400"
                        value={addForm.fk_ref_column}
                        onChange={e => setA('fk_ref_column', e.target.value)}
                        disabled={!addForm.fk_ref_table || refColsFetching}
                        required={addForm.is_foreign_key}
                      >
                        <option value="">
                          {addForm.fk_ref_table ? '— pick column —' : '— select table first —'}
                        </option>
                        {refCols.map(c => (
                          <option key={c.column_name} value={c.column_name}>
                            {c.column_name} ({c.data_type})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}
              </div>

              {/* ── DDL Metadata ───────────────────────────────────────────── */}
              <div className="space-y-3">
                {/* Default Value — hidden for FK or BOOLEAN */}
                {!addForm.is_foreign_key && addForm.column_type !== 'BOOLEAN' && (
                  <div>
                    <label className="label">Default Value
                      <span className="ml-1 text-[10px] font-normal text-slate-400">(optional — added as DEFAULT in DDL)</span>
                    </label>
                    <input className="input text-sm font-mono" value={addForm.default_value}
                      onChange={e => setA('default_value', e.target.value)}
                      placeholder={
                        addForm.column_type === 'TEXT'    ? "e.g. ACTIVE" :
                        addForm.column_type === 'INTEGER' ? "e.g. 0" :
                        addForm.column_type === 'DECIMAL' ? "e.g. 0.00" :
                        addForm.column_type === 'DATE'    ? "e.g. 2025-01-01" :
                        addForm.column_type === 'SELECT'  ? "e.g. PENDING" : "Default value"
                      } />
                  </div>
                )}

                {/* Column Comment */}
                <div>
                  <label className="label">Column Comment
                    <span className="ml-1 text-[10px] font-normal text-slate-400">(optional — stored as COMMENT ON COLUMN in DB)</span>
                  </label>
                  <input className="input text-sm" value={addForm.column_comment}
                    onChange={e => setA('column_comment', e.target.value)}
                    placeholder="Brief description of this column's purpose" />
                </div>
              </div>

              {/* SELECT options — only when type=SELECT and not FK */}
              {!addForm.is_foreign_key && addForm.column_type === 'SELECT' && (
                <div>
                  <label className="label">Options
                    <span className="ml-1 text-[10px] font-normal text-slate-400">(comma-separated)</span>
                  </label>
                  <input className="input text-sm" value={addForm.select_options}
                    onChange={e => setA('select_options', e.target.value)}
                    placeholder="Option A, Option B, Option C" />
                  <p className="text-[10px] text-slate-400 mt-0.5">Separate values with commas</p>
                </div>
              )}

              {/* CODE_MASTER group picker — only when type=CODE_MASTER and not FK */}
              {!addForm.is_foreign_key && addForm.column_type === 'CODE_MASTER' && (
                <div>
                  <label className="label">Code Master Group
                    <span className="ml-1 text-[10px] font-normal text-slate-400">(dropdown values come from this group)</span>
                  </label>
                  <CodeGroupPicker
                    groups={codeGroups}
                    value={addForm.select_options}
                    onChange={v => setA('select_options', v)}
                  />
                </div>
              )}

              <div className="flex gap-2 justify-end">
                <button type="button" onClick={() => { setShowAdd(false); setAddForm(EMPTY_ADD_FORM) }}
                  className="btn-secondary text-sm">
                  Cancel
                </button>
                <button type="submit" disabled={addMutation.isPending}
                  className="btn-primary text-sm flex items-center gap-1.5">
                  {addMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Add Column
                </button>
              </div>
            </form>
          ) : (
            <button
              onClick={() => setShowAdd(true)}
              className="flex items-center gap-1.5 text-sm text-indigo-600 hover:text-indigo-700 font-medium"
            >
              <Plus className="h-4 w-4" /> Add Column
            </button>
          )}
        </div>

        {/* Drop confirmation */}
        {dropConfirm && (
          <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[60] p-4">
            <div className="bg-white rounded-xl p-6 w-full max-w-sm shadow-2xl">
              <div className="flex items-start gap-3 mb-4">
                <AlertTriangle className="h-5 w-5 text-red-500 mt-0.5 flex-shrink-0" />
                <div>
                  <p className="font-semibold text-slate-800">Drop column?</p>
                  <p className="text-sm text-slate-500 mt-1">
                    <strong>{dropConfirm.column_label}</strong> (<code>{dropConfirm.column_code}</code>)
                    and <strong>all its data</strong> will be permanently deleted.
                    {dropConfirm.is_foreign_key && (
                      <span className="block mt-1 text-amber-600">
                        ⚠ The FK constraint <code>fk_{'{table}'}_{dropConfirm.column_code}</code> will be dropped first.
                      </span>
                    )}
                    This runs <code>ALTER TABLE DROP COLUMN</code> and cannot be undone.
                  </p>
                </div>
              </div>
              <div className="flex gap-2 justify-end">
                <button onClick={() => setDropConfirm(null)} className="btn-secondary">Cancel</button>
                <button
                  onClick={() => dropMutation.mutate(dropConfirm.column_code)}
                  disabled={dropMutation.isPending}
                  className="px-4 py-2 bg-red-600 text-white text-sm font-medium rounded-lg hover:bg-red-700 flex items-center gap-1.5"
                >
                  {dropMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                  Drop Column
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}


// ─── Dynamic field renderer ───────────────────────────────────────────────────

function DynamicField({ col, value, onChange, onSelectItem }) {
  const opts = useMemo<any>(() => {
    if (col.column_type !== 'SELECT' || !col.select_options) return []
    try { return JSON.parse(col.select_options) } catch { return [] }
  }, [col])

  // Foreign-key columns → dropdown of the referenced table's records
  const { data: fkOptions = [] } = useQuery({
    queryKey: ['cm-fk-options', col.fk_ref_table],
    queryFn:  () => masterCrudApi.masterLookup(col.fk_ref_table, { limit: 500 }),
    enabled:  !!(col.is_foreign_key && col.fk_ref_table),
    staleTime: 60_000,
  })

  // CODE_MASTER columns store the code sub-group id in select_options and pull
  // their options from /code-master/by-group/<id>.
  const codeGroupId = col.column_type === 'CODE_MASTER' ? col.select_options : null
  const { data: codeOptions = [] } = useQuery({
    queryKey: ['cm-code-group', codeGroupId],
    queryFn:  () => masterCrudApi.listCodesByGroup(codeGroupId),
    enabled:  !!codeGroupId,
    staleTime: 60_000,
  })

  if (col.column_type === 'CODE_MASTER') {
    return (
      <SearchableSelect
        value={value ?? ''}
        onChange={v => onChange(v)}
        options={codeOptions.map(c => ({ value: c.code_desc, label: c.display_code ? `${c.code_desc} (${c.display_code})` : c.code_desc, hint: c.display_code }))}
      />
    )
  }

  if (col.column_type === 'BOOLEAN') {
    return (
      <label className="flex items-center gap-2 cursor-pointer mt-1">
        <input type="checkbox" checked={!!value}
          onChange={e => onChange(e.target.checked)}
          className="h-4 w-4 rounded text-indigo-600" />
        <span className="text-sm text-slate-600">{col.column_label}</span>
      </label>
    )
  }

  if (col.column_type === 'SELECT') {
    return (
      <SearchableSelect
        value={value ?? ''}
        onChange={v => onChange(v)}
        options={opts.map(o => ({ value: o.value, label: o.label }))}
      />
    )
  }

  // Foreign Key — searchable dropdown of the referenced table's records (saves the id)
  if (col.is_foreign_key) {
    const optLabel = (o) => o.display || [o.code, o.name].filter(Boolean).join(' — ') || `#${o.id}`
    return (
      <div>
        <SearchableSelect
          value={value ?? ''}
          placeholder={`Select ${col.column_label}…`}
          onChange={v => {
            const id = v === '' || v === null || v === undefined ? null : parseInt(v, 10)
            onChange(id)
            if (onSelectItem) onSelectItem(col, fkOptions.find(o => String(o.id) === String(v)) || null)
          }}
          options={fkOptions.map(o => ({ value: o.id, label: optLabel(o), hint: o.code }))}
        />
        <p className="text-[10px] text-slate-400 mt-0.5 font-mono">→ {col.fk_ref_table}</p>
      </div>
    )
  }

  const inputType = col.column_type === 'DATE'    ? 'date'
    : col.column_type === 'INTEGER' ? 'number'
    : col.column_type === 'DECIMAL' ? 'number'
    : 'text'

  return (
    <input
      className="input text-sm"
      type={inputType}
      step={col.column_type === 'DECIMAL' ? '0.0001' : undefined}
      value={value ?? ''}
      onChange={e => onChange(e.target.value)}
      required={col.is_required}
      placeholder={col.column_label}
    />
  )
}


// ─── Add / Edit record modal ──────────────────────────────────────────────────

function RecordModal({ masterCode, item, extraColumns, onClose }) {
  const qc = useQueryClient()
  const isNew = !item

  const [form, setForm] = useState<any>(() => {
    const base = item
      ? { code: item.code, name: item.name, description: item.description ?? '', is_active: item.is_active }
      : { code: '', name: '', description: '', is_active: true }
    const extras: any = {}
    extraColumns.forEach(col => {
      extras[col.column_code] = item ? (item[col.column_code] ?? '') : ''
    })
    return { ...base, extra_fields: extras }
  })

  const setBase  = (k, v) => setForm(p => ({ ...p, [k]: v }))
  const setExtra = (colCode, v) => setForm(p => ({
    ...p, extra_fields: { ...p.extra_fields, [colCode]: v }
  }))
  // When an FK dropdown is selected, also fill a companion "<base>_code" column
  // (e.g. major_head_id → major_head_code) with the selected record's code, if it exists.
  const handleFkSelect = (col, item) => {
    const codeCol = col.column_code.replace(/_id$/, '') + '_code'
    if (extraColumns.some(c => c.column_code === codeCol)) {
      setForm(p => ({ ...p, extra_fields: { ...p.extra_fields, [codeCol]: (item ? (item.code ?? '') : '') } }))
    }
  }
  // Auto-managed columns are hidden from the form (saved automatically, not entered):
  //   • "<base>_code" companion of every FK column (filled from the selected record)
  //   • "full_head_code" (combined, computed below)
  const hiddenCols = useMemo<any>(() => {
    const s = new Set(['full_head_code'])
    extraColumns.forEach(c => { if (c.is_foreign_key) s.add(c.column_code.replace(/_id$/, '') + '_code') })
    return s
  }, [extraColumns])
  const visibleExtraColumns = extraColumns.filter(c => !hiddenCols.has(c.column_code))

  // Auto-build a combined "<major>-<minor>-<account>" code when a full_head_code column exists
  useEffect(() => {
    if (!extraColumns.some(c => c.column_code === 'full_head_code')) return
    const combined = [(form.extra_fields as any).major_head_code, (form.extra_fields as any).minor_head_code, form.code]
      .filter(v => v !== null && v !== undefined && v !== '').join('-')
    if ((form.extra_fields as any).full_head_code !== combined) {
      setForm(p => ({ ...p, extra_fields: { ...p.extra_fields, full_head_code: combined } }))
    }
  }, [form.code, (form.extra_fields as any).major_head_code, (form.extra_fields as any).minor_head_code])  // eslint-disable-line react-hooks/exhaustive-deps

  const mutation = useMutation({
    mutationFn: (data: any) => isNew
      ? customMasterApi.createRecord(masterCode, data)
      : customMasterApi.updateRecord(masterCode, item.id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['custom-records', masterCode] })
      onClose()
    },
    onError: (e: any) => alert(e.response?.data?.detail || 'Save failed'),
  })

  return (
    <div className="fixed inset-0 bg-black/50 flex items-start justify-center z-50 overflow-y-auto pt-10 pb-10">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg mx-4">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <h3 className="font-semibold text-slate-800">{isNew ? 'Add Record' : 'Edit Record'}</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600">
            <X className="h-5 w-5" />
          </button>
        </div>

        <form
          onSubmit={e => { e.preventDefault(); mutation.mutate(form) }}
          className="p-5 space-y-4"
        >
          {/* ── System fields ── */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Code <span className="text-red-500">*</span></label>
              <input className="input font-mono text-sm" value={form.code}
                onChange={e => setBase('code', e.target.value)}
                placeholder="e.g. VEN-001" required />
            </div>
            <div>
              <label className="label">Name <span className="text-red-500">*</span></label>
              <input className="input text-sm" value={form.name}
                onChange={e => setBase('name', e.target.value)}
                placeholder="Display name" required />
            </div>
          </div>
          <div>
            <label className="label">Description</label>
            <input className="input text-sm" value={form.description}
              onChange={e => setBase('description', e.target.value)}
              placeholder="Optional description" />
          </div>

          {/* ── Extra fields (auto-managed code columns hidden) ── */}
          {visibleExtraColumns.length > 0 && (
            <div className="border-t border-slate-100 pt-3">
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">
                Additional Fields
              </p>
              <div className="space-y-3">
                {visibleExtraColumns.map(col => (
                  <div key={col.column_code}>
                    {col.column_type !== 'BOOLEAN' && (
                      <label className="label text-sm">
                        {col.column_label}
                        {col.is_required && <span className="text-red-500 ml-0.5">*</span>}
                        {col.column_comment && (
                          <span className="ml-1 text-[10px] font-normal text-slate-400 italic">
                            — {col.column_comment}
                          </span>
                        )}
                      </label>
                    )}
                    <DynamicField
                      col={col}
                      value={form.extra_fields[col.column_code]}
                      onChange={v => setExtra(col.column_code, v)}
                      onSelectItem={handleFkSelect}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          <div>
            <label className="flex items-center gap-2 cursor-pointer text-sm">
              <input type="checkbox" checked={form.is_active}
                onChange={e => setBase('is_active', e.target.checked)}
                className="h-4 w-4 rounded text-indigo-600" />
              <span className="text-slate-600">Active</span>
            </label>
          </div>

          <div className="flex gap-2 justify-end pt-2">
            <button type="button" onClick={onClose} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={mutation.isPending} className="btn-primary flex items-center gap-1.5">
              {mutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              {isNew ? 'Create' : 'Update'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}


// ─── Main page ────────────────────────────────────────────────────────────────

export default function CustomMasterPage() {
  const { masterCode } = useParams()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { user } = useAuth()
  const [editItem, setEditItem]           = useState<any>(null)
  const [deleteConfirm, setDeleteConfirm] = useState<any>(null)
  const [search, setSearch]               = useState('')
  const [showColMgr, setShowColMgr]       = useState(false)

  // All custom masters (for FK picker in column manager)
  const { data: masters = [] } = useQuery({
    queryKey: ['custom-masters'],
    queryFn:  customMasterApi.listMasters,
  })
  const masterDef = masters.find(m => m.master_code === masterCode)

  // Extra column definitions
  const { data: extraColumns = [], isLoading: colsLoading } = useQuery({
    queryKey: ['custom-columns', masterCode],
    queryFn:  () => customMasterApi.listColumns(masterCode),
    enabled:  !!masterCode,
  })

  // Records
  const { data: records = [], isLoading } = useQuery({
    queryKey: ['custom-records', masterCode, search],
    queryFn:  () => customMasterApi.listRecords(masterCode, search ? { q: search } : {}),
    enabled:  !!masterCode,
  })

  const activeCount = useMemo<any>(() => records.filter(r => r.is_active).length, [records])

  const deleteMutation = useMutation({
    mutationFn: (id: any) => customMasterApi.deleteRecord(masterCode, id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['custom-records', masterCode] })
      qc.invalidateQueries({ queryKey: ['custom-masters'] })
      setDeleteConfirm(null)
    },
    onError: (e: any) => alert(e.response?.data?.detail || 'Delete failed'),
  })

  return (
    <div className="flex flex-col h-full">

      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-white flex-shrink-0">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate('/admin/masters')}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors">
            <ArrowLeft className="h-4 w-4" />
          </button>
          <Database className="h-5 w-5 text-indigo-500" />
          <div>
            <h1 className="text-base font-semibold text-slate-900">
              {masterDef?.master_name || masterCode}
            </h1>
            <p className="text-xs text-slate-400 font-mono">{masterCode}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {user?.is_superuser && (
            <button
              onClick={() => setShowColMgr(true)}
              className="flex items-center gap-1.5 text-sm text-slate-600 hover:text-indigo-600 px-3 py-1.5 border border-slate-200 rounded-lg hover:border-indigo-200 hover:bg-indigo-50 transition-colors"
              title="Manage extra columns"
            >
              <Settings2 className="h-4 w-4" />
              Columns
              {extraColumns.length > 0 && (
                <span className="ml-0.5 text-xs bg-indigo-100 text-indigo-700 px-1.5 py-0.5 rounded-full font-medium">
                  +{extraColumns.length}
                </span>
              )}
            </button>
          )}
          <button
            onClick={() => setEditItem(false)}
            className="btn-primary flex items-center gap-1.5 text-sm"
          >
            <Plus className="h-4 w-4" /> Add Record
          </button>
        </div>
      </div>

      {/* Search bar */}
      <div className="px-6 py-3 border-b border-slate-100 bg-slate-50 flex-shrink-0">
        <input
          className="input max-w-sm text-sm"
          placeholder="Search by code or name…"
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
      </div>

      {/* Stats bar */}
      {!isLoading && records.length > 0 && (
        <div className="px-6 py-3 border-b border-slate-100 flex items-center gap-6 flex-shrink-0 bg-gradient-to-r from-slate-50 to-white">
          <div className="flex items-baseline gap-1.5">
            <span className="text-xl font-bold text-slate-800">{records.length}</span>
            <span className="text-xs text-slate-400 font-medium">records</span>
          </div>
          {activeCount > 0 && (
            <div className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_4px_#34d399]" />
              <span className="text-xs font-semibold text-emerald-600">{activeCount} active</span>
            </div>
          )}
          {activeCount < records.length && (
            <div className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-slate-300" />
              <span className="text-xs font-medium text-slate-400">{records.length - activeCount} inactive</span>
            </div>
          )}
        </div>
      )}

      {/* Table */}
      <div className="flex-1 overflow-auto">
        {isLoading ? (
          <div className="flex items-center justify-center py-20 text-slate-400 gap-2">
            <Loader2 className="h-5 w-5 animate-spin" /> Loading…
          </div>
        ) : records.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-slate-400">
            <div className="h-16 w-16 rounded-2xl bg-slate-100 flex items-center justify-center mb-4">
              <Database className="h-8 w-8 text-slate-300" />
            </div>
            <p className="text-sm font-medium text-slate-500">{search ? 'No records match your search.' : 'No records yet.'}</p>
            <p className="text-xs text-slate-400 mt-1">{search ? 'Try a different keyword.' : 'Add the first record to get started.'}</p>
            {!search && (
              <button onClick={() => setEditItem(false)} className="mt-4 btn-primary text-xs">
                + Add First Record
              </button>
            )}
          </div>
        ) : (
          <table className="min-w-full border-separate border-spacing-0">
            <thead className="sticky top-0 z-10">
              <tr>
                <th className="px-5 py-3 text-left text-[10px] font-bold text-slate-400 uppercase tracking-widest bg-slate-50 border-b border-slate-200 w-36">Code</th>
                <th className="px-5 py-3 text-left text-[10px] font-bold text-slate-400 uppercase tracking-widest bg-slate-50 border-b border-slate-200">
                  {masterDef?.master_name || 'Name'}
                </th>
                <th className="px-5 py-3 text-left text-[10px] font-bold text-slate-400 uppercase tracking-widest bg-slate-50 border-b border-slate-200">Description</th>
                {extraColumns.map(col => (
                  <th key={col.column_code} className="px-5 py-3 text-left text-[10px] font-bold text-slate-400 uppercase tracking-widest bg-slate-50 border-b border-slate-200">
                    <span className="flex items-center gap-1">
                      {col.column_label}
                      {col.is_foreign_key && <Link2 className="h-2.5 w-2.5 text-amber-400" />}
                    </span>
                  </th>
                ))}
                <th className="px-5 py-3 text-left text-[10px] font-bold text-slate-400 uppercase tracking-widest bg-slate-50 border-b border-slate-200 w-28">Status</th>
                <th className="px-5 py-3 text-right text-[10px] font-bold text-slate-400 uppercase tracking-widest bg-slate-50 border-b border-slate-200 w-24">Actions</th>
              </tr>
            </thead>
            <tbody>
              {records.map((row, idx) => (
                <tr
                  key={row.id}
                  className="group relative transition-colors duration-100 hover:bg-indigo-50/50 bg-white border-b border-slate-100"
                >
                  {/* left accent on hover */}
                  <td className="px-5 py-3 relative">
                    <span className="absolute left-0 top-0 bottom-0 w-0.5 bg-indigo-400 opacity-0 group-hover:opacity-100 transition-opacity rounded-r" />
                    <code className="text-[11px] font-mono font-semibold text-indigo-600 bg-indigo-50 border border-indigo-100 px-2 py-0.5 rounded-md">
                      {row.code}
                    </code>
                  </td>
                  <td className="px-5 py-3">
                    <span className="text-sm font-semibold text-slate-800">{row.name}</span>
                  </td>
                  <td className="px-5 py-3 max-w-xs">
                    <span className="text-xs text-slate-400 truncate block">{row.description || <span className="text-slate-200">—</span>}</span>
                  </td>
                  {extraColumns.map(col => (
                    <td key={col.column_code} className="px-5 py-3">
                      {col.column_type === 'BOOLEAN'
                        ? (row[col.column_code]
                          ? <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600"><CheckCircle className="h-3.5 w-3.5" /> Yes</span>
                          : <span className="text-xs text-slate-300">No</span>)
                        : <span className="text-sm text-slate-600">{row[col.column_code] != null ? String(row[col.column_code]) : <span className="text-slate-200">—</span>}</span>
                      }
                    </td>
                  ))}
                  <td className="px-5 py-3">
                    {row.is_active
                      ? <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Active
                        </span>
                      : <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-400 bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-full">
                          <span className="h-1.5 w-1.5 rounded-full bg-slate-400" /> Inactive
                        </span>
                    }
                  </td>
                  <td className="px-5 py-3">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        onClick={() => setEditItem(row)}
                        className="p-1.5 text-slate-300 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
                        title="Edit"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => setDeleteConfirm(row)}
                        className="p-1.5 text-slate-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                        title="Delete"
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

      {/* Column Manager */}
      {showColMgr && (
        <ColumnManager
          masterCode={masterCode}
          columns={extraColumns}
          isLoading={colsLoading}
          customMasters={masters}
          onClose={() => setShowColMgr(false)}
        />
      )}

      {/* Add/Edit modal */}
      {editItem !== null && (
        <RecordModal
          masterCode={masterCode}
          item={editItem || null}
          extraColumns={extraColumns}
          onClose={() => setEditItem(null)}
        />
      )}

      {/* Delete confirm */}
      {deleteConfirm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl p-6 w-full max-w-sm shadow-2xl">
            <p className="font-semibold text-slate-800 mb-2">Delete this record?</p>
            <p className="text-sm text-slate-500 mb-4">
              <strong>{deleteConfirm.name}</strong> ({deleteConfirm.code}) will be permanently deleted.
            </p>
            <div className="flex gap-2 justify-end">
              <button onClick={() => setDeleteConfirm(null)} className="btn-secondary">Cancel</button>
              <button
                onClick={() => deleteMutation.mutate(deleteConfirm.id)}
                disabled={deleteMutation.isPending}
                className="px-4 py-2 bg-red-600 text-white text-sm font-medium rounded-lg hover:bg-red-700 flex items-center gap-1.5"
              >
                {deleteMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
