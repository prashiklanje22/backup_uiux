import React, { useState, useRef, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Plus, Edit2, X, Loader2, BookOpen, Check, Star, Search, Trash2, ChevronRight, Database, Filter, HelpCircle } from 'lucide-react'
import { driver } from 'driver.js'
import 'driver.js/dist/driver.css'
import client from '../../core/api/client'
import { adminApi } from '../../core/api/adminApi'
import featureFlags from '../../config/featureFlags'
import CodeGroupPicker from '../shared/CodeGroupPicker'
import SearchableSelect from '../../components/SearchableSelect'
import TranslationsInput from '../i18n/TranslationsInput'

const DATA_TYPES = [
  'VARCHAR', 'TEXT', 'INTEGER', 'NUMERIC', 'BOOLEAN', 'DATE', 'TIMESTAMP',
  'EMAIL', 'MOBILE', 'URL', 'PASSWORD', 'ENCRYPTED', 'COLOR', 'TIME', 'DATETIME', 'RANGE', 'TOGGLE', 'RADIO', 'CHECKBOX',
]

const TYPE_COLORS = {
  VARCHAR:   'bg-sky-50 text-sky-700',
  TEXT:      'bg-blue-50 text-blue-700',
  INTEGER:   'bg-violet-50 text-violet-700',
  NUMERIC:   'bg-indigo-50 text-indigo-700',
  BOOLEAN:   'bg-pink-50 text-pink-700',
  DATE:      'bg-amber-50 text-amber-700',
  TIMESTAMP: 'bg-orange-50 text-orange-700',
  ENCRYPTED: 'bg-red-50 text-red-700',
  PASSWORD:  'bg-red-50 text-red-700',
}

// â”€â”€â”€ Static Options Row Builder â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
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
          No options yet â€” click <strong>Add Option</strong> below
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


// ─── Field Modal ──────────────────────────────────────────────────────────────

function FieldModal({ field, onClose }) {
  const qc = useQueryClient()
  const isEdit = !!field
  // Enabled UI locales for the Translations widget — fetched once from
  // /auth/config so a deployment can add another locale by editing .env only.
  const [_i18nLocales, _setI18nLocales] = useState<string[]>(['en', 'hi'])
  useEffect(() => {
    client.get('/auth/config').then(r => {
      const arr = r.data?.locales_enabled
      if (Array.isArray(arr) && arr.length) _setI18nLocales(arr)
    }).catch(() => { /* keep default */ })
  }, [])

  // Same data sources as ColumnEditor
  // master-tables changes as soon as an admin creates a master via Form Designer /
  // DB Designer, so keep the cache lifetime short and always refetch on window focus.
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
  const [form, setForm] = useState({
    field_code:          field?.field_code          ?? '',
    field_label:         field?.field_label         ?? '',
    data_type:           field?.data_type           ?? 'VARCHAR',
    ref_type:            field?.ref_type            ?? '',
    ref_target:          field?.ref_target          ?? '',
    ref_filter:          field?.ref_filter          ?? '',
    ref_display_fields:  field?.ref_display_fields  ?? '',
    default_value:       field?.default_value       ?? '',
    is_required:         field?.is_required         ?? false,
    show_in_list:        field?.show_in_list        ?? false,
    show_in_form:        field?.show_in_form        ?? true,
    is_common_field:     field?.is_common_field     ?? false,
    category:            field?.category            ?? '',
    help_text:           field?.help_text           ?? '',
    order_hint:          field?.order_hint          ?? 0,
    ui_widget:           field?.ui_widget           ?? null,
  })
  const [staticRows, setStaticRows] = useState(
    Array.isArray(field?.static_options) ? field.static_options : []
  )
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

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

  const mutation = useMutation({
    mutationFn: (data: any) =>
      isEdit
        ? client.put(`/admin/field-library/${field.id}`, data).then(r => r.data)
        : client.post('/admin/field-library', data).then(r => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['field-library'] })
      qc.invalidateQueries({ queryKey: ['field-library-all'] })
      qc.invalidateQueries({ queryKey: ['field-library-common'] })
      onClose()
    },
    onError: (e: any) => alert(e.response?.data?.detail || 'Failed to save field'),
  })

  const handleSubmit = (e) => {
    e.preventDefault()
    if (!form.field_code.trim()) return alert('Field code is required')
    if (!form.field_label.trim()) return alert('Field label is required')
    let static_options = null
    if (form.ref_type === 'STATIC') {
      const validRows = staticRows.filter(r => r.value.trim() || r.label.trim())
      static_options = validRows.length > 0 ? validRows : null
    }
    mutation.mutate({
      ...form,
      field_code:         form.field_code.trim().toLowerCase().replace(/\s+/g, '_'),
      ref_type:           form.ref_type           || null,
      ref_target:         form.ref_target         || null,
      ref_filter:         form.ref_filter         || null,
      ref_display_fields: form.ref_display_fields || null,
      static_options,
      default_value:      form.default_value      || null,
      help_text:          form.help_text          || null,
      order_hint:         parseInt(form.order_hint) || 0,
    })
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-start justify-center z-50 p-4 overflow-y-auto">
      <div id="fl-modal-card" className="bg-white rounded-xl shadow-2xl w-full max-w-2xl my-6">
        <div className="flex items-center justify-between px-5 py-4 border-b">
          <h3 className="font-semibold text-slate-800">{isEdit ? 'Edit Field' : 'New Field Definition'}</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600"><X className="h-5 w-5" /></button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">

          {/* Code + Data Type */}
          <div id="fl-modal-code-type" className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Field Code *</label>
              <input
                className="input font-mono"
                value={form.field_code}
                onChange={e => set('field_code', e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                placeholder="e.g. financial_year_id"
                disabled={isEdit}
                required
              />
              <p className="text-xs text-slate-400 mt-0.5">snake_case, letters/numbers/underscore only</p>
            </div>
            <div>
              <label className="label">Data Type *</label>
              <SearchableSelect
                value={form.data_type}
                onChange={v => set('data_type', v)}
                options={DATA_TYPES.map(t => ({ value: t, label: t }))}
                placeholder="Select data type…"
              />
            </div>
          </div>

          {/* Label — with per-locale translations. Any form that later drops
              this field in inherits both the source label AND the translations
              (unless the Form Designer overrides them per form). */}
          <div id="fl-modal-label">
            <label className="label">Field Label *</label>
            <TranslationsInput
              value={form.field_label}
              onChange={v => set('field_label', v)}
              locales={_i18nLocales}
              fromLocale="en"
              placeholder="e.g. Financial Year"
            />
          </div>

          {/* Reference / Source */}
          <div id="fl-modal-ref">
            <label className="label">Reference / Source</label>
            <select className="input" value={form.ref_type} onChange={e => set('ref_type', e.target.value)}>
              <option value="">No Reference (plain input)</option>
              <option value="CODE_MASTER">Code Master Group</option>
              <option value="MASTER">Master Table (financial_years, departmentsâ€¦)</option>
              <option value="FORM">Generated Form Records</option>
              <option value="STATIC">Static Dropdown Options</option>
              <option value="API">External API Endpoint</option>
              <option value="INTEGRATION">Integration (Internal DB / External API)</option>
            </select>
          </div>

          {/* MASTER: searchable dropdown of every master (grouped by category via the hint column). */}
          {form.ref_type === 'MASTER' && (
            <div>
              <label className="label">Master Table</label>
              <SearchableSelect
                value={form.ref_target || ''}
                onChange={v => set('ref_target', v || '')}
                options={[
                  { value: '', label: '— Select —' },
                  ...masterTables.map((m: any) => ({
                    value: m.code,
                    label: `${m.name} (${m.code})`,
                    hint:  m.group ? `${m.group} Masters` : undefined,
                  })),
                ]}
                placeholder="Search masters…"
              />
            </div>
          )}

          {/* FORM: dropdown of generated tables + Status Filter + Display Fields â€” same as ColumnEditor */}
          {form.ref_type === 'FORM' && (
            <div className="space-y-3">
              <div>
                <label className="label">Target Form</label>
                <SearchableSelect
                  value={form.ref_target || ''}
                  onChange={v => set('ref_target', v || '')}
                  options={[
                    { value: '', label: '— Select Form —' },
                    ...genTables.map((t: any) => ({
                      value: t.table_code,
                      label: `${t.display_name} (${t.table_code})`,
                      hint:  t.module_code,
                    })),
                  ]}
                  placeholder="Search forms…"
                />
              </div>
              <div>
                <label className="label">Status Filter</label>
                <input
                  className="input"
                  value={form.ref_filter}
                  onChange={e => set('ref_filter', e.target.value)}
                  placeholder="e.g. APPROVED"
                />
              </div>
              <div>
                <label className="label">Display Fields</label>
                <input
                  className="input"
                  value={form.ref_display_fields}
                  onChange={e => set('ref_display_fields', e.target.value)}
                  placeholder="e.g. record_number,amount"
                />
              </div>
            </div>
          )}

          {/* STATIC: row-based options builder */}
          {form.ref_type === 'STATIC' && (
            <div className="p-3 bg-violet-50 border border-violet-200 rounded-lg">
              <StaticOptionsBuilder rows={staticRows} onChange={setStaticRows} />
            </div>
          )}

          {/* API: URL + Value Key + Label Key */}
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
                    value={form.ref_target}
                    onChange={e => set('ref_target', e.target.value)}
                    placeholder={isExternal ? 'https://api.example.com/v1/options' : '/api/departments'}
                  />
                  <p className="text-[10px] text-slate-400 mt-0.5">
                    {isExternal
                      ? 'Full external URL â€” called from the browser directly'
                      : 'Relative path on this server â€” e.g. /api/financial-years'}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="label">Value Key</label>
                    <input
                      className="input font-mono text-sm"
                      value={form.ref_filter}
                      onChange={e => set('ref_filter', e.target.value)}
                      placeholder="e.g. id"
                    />
                    <p className="text-[10px] text-slate-400 mt-0.5">JSON field used as option value</p>
                  </div>
                  <div>
                    <label className="label">Label Key</label>
                    <input
                      className="input font-mono text-sm"
                      value={form.ref_display_fields}
                      onChange={e => set('ref_display_fields', e.target.value)}
                      placeholder="e.g. name"
                    />
                    <p className="text-[10px] text-slate-400 mt-0.5">JSON field shown as option label</p>
                  </div>
                </div>
              </div>
            )
          })()}

          {/* INTEGRATION: pick a configured integration + value/label keys */}
          {form.ref_type === 'INTEGRATION' && (
            <div className="space-y-3 p-3 bg-violet-50 border border-violet-200 rounded-lg">
              <p className="text-xs font-semibold text-violet-700">Integration Configuration</p>
              <div>
                <label className="label">Integration</label>
                <select
                  className="input"
                  value={form.ref_target}
                  onChange={e => set('ref_target', e.target.value)}
                >
                  <option value="">â€” Select integration â€”</option>
                  {integrations.filter(i => i.is_active).map(i => (
                    <option key={i.name} value={i.name}>
                      {i.display_name} ({i.integration_type === 'INTERNAL' ? 'Internal DB' : 'External API'})
                    </option>
                  ))}
                </select>
                <p className="text-[10px] text-slate-400 mt-0.5">
                  Integrations are managed in Admin â†’ Integrations
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Value Key</label>
                  <input
                    className="input font-mono text-sm"
                    value={form.ref_filter}
                    onChange={e => set('ref_filter', e.target.value)}
                    placeholder="e.g. id"
                  />
                  <p className="text-[10px] text-slate-400 mt-0.5">Field used as the saved value</p>
                </div>
                <div>
                  <label className="label">Label Key</label>
                  <input
                    className="input font-mono text-sm"
                    value={form.ref_display_fields}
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
          )}

          {/* CODE_MASTER: searchable floating group picker */}
          {form.ref_type === 'CODE_MASTER' && (
            <div className="space-y-3 p-3 rounded-lg" style={{ background: '#eef2ff', border: '1px solid #c7d2fe' }}>
              <p className="text-xs font-semibold" style={{ color: '#4338ca' }}>Code Master Group</p>
              <div>
                <label className="label">Select Group</label>
                <CodeGroupPicker
                  groups={codeGroups}
                  value={form.ref_target}
                  onChange={v => set('ref_target', v)}
                />
                <p className="text-[10px] mt-1.5" style={{ color: '#6366f1' }}>
                  Values are managed in Admin â†’ Code Master
                </p>
              </div>
              {form.ref_target && (
                <p className="text-[10px] rounded px-2 py-1 font-mono" style={{ background: '#e0e7ff', color: '#4338ca' }}>
                  GET /api/code-master/by-group/{form.ref_target}
                </p>
              )}
            </div>
          )}

          {/* Default Value + Category */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Default Value</label>
              <input
                className="input"
                value={form.default_value}
                onChange={e => set('default_value', e.target.value)}
                placeholder="Optional default"
              />
            </div>
            <div>
              <label className="label">Category</label>
              <input
                className="input"
                value={form.category}
                onChange={e => set('category', e.target.value)}
                placeholder="e.g. BUDGET, COMMON"
                list="category-suggestions"
              />
              <datalist id="category-suggestions">
                {['COMMON','BUDGET','BUDGET_ALLOCATION','BUDGET_ESTIMATE','BUDGET_DISTRIBUTION',
                  'BUDGET_FREEZE','BUDGET_CONTROL_RULE','BUDGET_REAPPROPRIATION',
                  'BUDGET_SUPPLEMENTARY','BUDGET_SURRENDER','SANCTION'].map(c =>
                  <option key={c} value={c} />
                )}
              </datalist>
            </div>
          </div>

          {/* Help Text */}
          <div>
            <label className="label">Help Text</label>
            <input className="input" value={form.help_text} onChange={e => set('help_text', e.target.value)} placeholder="Optional hint shown to users" />
          </div>

          {/* Flags + Order */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Display Order</label>
              <input type="number" className="input" value={form.order_hint} onChange={e => set('order_hint', e.target.value)} min={0} />
            </div>
            <div className="flex flex-col gap-2 pt-5">
              <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input type="checkbox" checked={form.is_required} onChange={e => set('is_required', e.target.checked)} className="rounded" />
                Required
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input type="checkbox" checked={form.show_in_list} onChange={e => set('show_in_list', e.target.checked)} className="rounded" />
                Show in List
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input type="checkbox" checked={form.show_in_form} onChange={e => set('show_in_form', e.target.checked)} className="rounded" />
                Show in Form
              </label>
            </div>
          </div>

          {/* Auto-add common flag */}
          <div id="fl-modal-common" className="p-3 bg-amber-50 border border-amber-200 rounded-lg">
            <label className="flex items-center gap-2 text-sm cursor-pointer font-semibold text-amber-700">
              <input type="checkbox" checked={form.is_common_field} onChange={e => set('is_common_field', e.target.checked)} className="rounded" />
              <Star className="h-3.5 w-3.5" /> Auto-add to all new forms
            </label>
            <p className="text-[10px] text-amber-600 mt-1 ml-6">
              Common fields are automatically added when any new table is created in Table Designer.
            </p>
          </div>

          <div id="fl-modal-submit" className="flex gap-2 justify-end pt-2">
            <button type="button" onClick={onClose} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={mutation.isPending} className="btn-primary flex items-center gap-1.5">
              {mutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              {isEdit ? 'Save Changes' : 'Add to Library'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

// â”€â”€â”€ Skeleton row â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function SkeletonRows() {
  return Array.from({ length: 8 }).map((_, i) => (
    <tr key={i} className="border-b border-slate-100">
      <td className="px-4 py-1">
        <div className="h-3.5 bg-slate-200 rounded animate-pulse w-36 mb-1.5" />
        <div className="h-2.5 bg-slate-100 rounded animate-pulse w-24" />
      </td>
      <td className="px-4 py-1"><div className="h-5 bg-slate-200 rounded animate-pulse w-16" /></td>
      <td className="px-4 py-1"><div className="h-3 bg-slate-100 rounded animate-pulse w-28" /></td>
      <td className="px-4 py-1"><div className="h-3 bg-slate-100 rounded animate-pulse w-20" /></td>
      <td className="px-4 py-1"><div className="h-3 bg-slate-100 rounded animate-pulse w-16" /></td>
      <td className="px-4 py-1 text-center"><div className="h-3.5 w-3.5 bg-slate-200 rounded animate-pulse mx-auto" /></td>
      <td className="px-4 py-1 text-center"><div className="h-3.5 w-3.5 bg-slate-200 rounded animate-pulse mx-auto" /></td>
      <td className="px-4 py-1 text-right"><div className="h-7 w-7 bg-slate-100 rounded-lg animate-pulse ml-auto" /></td>
    </tr>
  ))
}


// â”€â”€â”€ Main Page â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export default function FieldLibrary() {
  const [modalField, setModalField]         = useState<any>(null)
  const [search, setSearch]                 = useState('')
  const [typeFilter, setTypeFilter]         = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [commonOnly, setCommonOnly]         = useState(false)
  const driverRef = useRef<any>(null)


  const startFieldTour = () => {
    if (!featureFlags.ENABLE_TOUR) return
    driverRef.current?.destroy()

    const dObj = driver({
      showProgress: true, animate: true, overlayOpacity: 0.45,
// @ts-ignore -- driver.js Config type lacks allowHTML
      smoothScroll: true, allowClose: true, allowHTML: true,
      stagePadding: 8, stageRadius: 10,
      popoverClass: 'gfp-tour-popover',
      progressText: 'Step {{current}} of {{total}}',
      nextBtnText: 'Next â†’', prevBtnText: 'â† Back', doneBtnText: 'âœ“ Done',
      steps: [
        {
          element: '#fl-header',
          popover: {
            title: 'ðŸ“š Field Library',
            description: 'Field Library stores <strong>reusable field blueprints</strong>. Define a field once â€” like <em>Financial Year</em> or <em>Department</em> â€” and reuse it across all forms without reconfiguring each time.',
            side: 'bottom', align: 'start',
          },
        },
        {
          element: '#fl-stats',
          popover: {
            title: 'ðŸ“Š Library Stats',
            description: '<strong>Fields</strong> â€” total blueprints in the library. <strong>Common</strong> â€” fields auto-added to every new form you create, saving repetitive setup.',
            side: 'bottom', align: 'end',
          },
        },
        {
          element: '#fl-add-btn',
          popover: {
            title: 'âž• Add a New Field',
            description: 'Click <strong>Next</strong> to open the <em>New Field</em> form and see how a field blueprint is defined.',
            side: 'bottom', align: 'end',
            onNextClick: () => {
              setModalField(false)
              setTimeout(() => dObj.moveNext(), 280)
            },
          },
        },
        {
          element: '#fl-modal-card',
          popover: {
            title: 'ðŸ—‚ï¸ New Field Form',
            description: 'This dialog lets you define a new reusable field. Each section controls a different aspect â€” we\'ll walk through them now.',
            side: 'left', align: 'start',
          },
        },
        {
          element: '#fl-modal-code-type',
          popover: {
            title: 'ðŸ”‘ Field Code & Data Type',
            description: '<strong>Field Code</strong> is the unique snake_case identifier stored in the database (e.g. <code>financial_year_id</code>). <strong>Data Type</strong> determines the column type â€” VARCHAR for text, INTEGER for numbers, DATE for dates, etc.',
            side: 'bottom', align: 'start',
          },
        },
        {
          element: '#fl-modal-label',
          popover: {
            title: 'ðŸ·ï¸ Field Label',
            description: 'The <strong>Field Label</strong> is the human-readable name shown to users on forms and lists. Make it clear and descriptive â€” this is what end users see.',
            side: 'bottom', align: 'start',
          },
        },
        {
          element: '#fl-modal-ref',
          popover: {
            title: 'ðŸ”— Reference / Source',
            description: 'Controls where dropdown options come from. <strong>Master Table</strong> â€” reference data like Departments. <strong>Static</strong> â€” hard-coded options you define. <strong>Form</strong> â€” values from another form\'s records. Leave blank for plain text/number input.',
            side: 'bottom', align: 'start',
          },
        },
        {
          element: '#fl-modal-common',
          popover: {
            title: 'â­ Auto-add to All Forms',
            description: 'When checked, this field is <strong>automatically injected</strong> into every new form created in the Table Designer. Use it for fields that appear on almost every form â€” like <em>Remarks</em>, <em>Financial Year</em>, or <em>Created By</em>.',
            side: 'top', align: 'start',
          },
        },
        {
          element: '#fl-modal-submit',
          popover: {
            title: 'ðŸ’¾ Save the Blueprint',
            description: 'Click <strong>Add to Library</strong> to save this field definition. It immediately becomes available for form designers to add to any form. Click <strong>Next</strong> to close the form and continue the tour.',
            side: 'top', align: 'end',
            onNextClick: () => {
              setModalField(null)
              setTimeout(() => dObj.moveNext(), 280)
            },
          },
        },
        {
          element: '#fl-common-banner',
          popover: {
            title: 'â­ Common Fields Banner',
            description: 'Fields marked as <strong>Common</strong> appear here as quick chips. Hover any chip to edit that field. These are the "always-on" fields auto-inserted in new forms.',
            side: 'bottom', align: 'start',
          },
        },
        {
          element: '#fl-search',
          popover: {
            title: 'ðŸ” Search Fields',
            description: 'Type a <strong>name or code</strong> to filter the list instantly. Useful as the library grows â€” find <em>department</em> or <em>amount</em> in one keystroke.',
            side: 'bottom', align: 'start',
          },
        },
        {
          element: '#fl-type-chips',
          popover: {
            title: 'ðŸ·ï¸ Filter by Data Type',
            description: 'Click any type chip to show only fields of that data type. Click again to clear the filter.',
            side: 'top', align: 'start',
          },
        },
        {
          element: '#fl-table',
          popover: {
            title: 'ðŸ“‹ Field List',
            description: 'Each row is one reusable field. Columns show its <strong>Type</strong>, <strong>Reference</strong> source, <strong>Category</strong>, and Required status. Click the edit icon on any row to modify it.',
            side: 'top', align: 'start',
          },
        },
      ],
    })

    driverRef.current = dObj
    dObj.drive()
  }

  const { data: fields = [], isLoading } = useQuery({
    queryKey: ['field-library'],
    queryFn: () => client.get('/admin/field-library').then(r => r.data),
  })

  const commonFields = fields.filter(f => f.is_common_field).sort((a, b) => a.order_hint - b.order_hint)
  const categories   = [...new Set(fields.map(f => f.category).filter(Boolean))].sort()

  const filtered = fields.filter(f => {
    if (commonOnly && !f.is_common_field) return false
    if (typeFilter && f.data_type !== typeFilter) return false
    if (categoryFilter && f.category !== categoryFilter) return false
    if (search) {
      const q = search.toLowerCase()
      return f.field_label.toLowerCase().includes(q) || f.field_code.toLowerCase().includes(q)
    }
    return true
  }).sort((a, b) =>
    (a.field_label || '').localeCompare(b.field_label || '', undefined, { sensitivity: 'base' })
  )

  const isFiltering = !!(search || typeFilter || categoryFilter || commonOnly)

  return (
    <div className="min-h-full bg-slate-50/70">

      {/* â”€â”€ Page header â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */}
      <div id="fl-header" className="bg-white border-b border-slate-200 shadow-sm px-6 py-3">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shadow-md shadow-indigo-200 flex-shrink-0">
              <BookOpen className="h-4.5 w-4.5 text-white" style={{ width: 18, height: 18 }} />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900 tracking-tight">Field Library</h1>
              <p className="text-sm text-slate-400 mt-0.5">Reusable field blueprints for all forms</p>
            </div>
          </div>

          <div id="fl-header-actions" className="hidden sm:flex items-center gap-3">
            {featureFlags.ENABLE_TOUR && (
              <button
                onClick={startFieldTour}
                title="Take a guided tour"
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium border border-indigo-200 text-indigo-600 bg-indigo-50 hover:bg-indigo-100 transition-colors"
              >
                <HelpCircle className="h-4 w-4" />
                Tour
              </button>
            )}
            <div id="fl-stats" className="flex items-center gap-3">
              <div className="text-center px-4 py-2 bg-indigo-50 rounded-xl ring-1 ring-indigo-100">
                <p className="text-lg font-bold text-indigo-700">{isLoading ? 'â€”' : fields.length}</p>
                <p className="text-[10px] font-semibold text-indigo-400 uppercase tracking-wider">Fields</p>
              </div>
              <div className="text-center px-4 py-2 bg-amber-50 rounded-xl ring-1 ring-amber-100">
                <p className="text-lg font-bold text-amber-600">{isLoading ? 'â€”' : commonFields.length}</p>
                <p className="text-[10px] font-semibold text-amber-400 uppercase tracking-wider">Common</p>
              </div>
            </div>
            <button
              id="fl-add-btn"
              onClick={() => setModalField(false)}
              className="flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl transition-colors shadow-sm shadow-indigo-200"
            >
              <Plus className="h-4 w-4" /> Add Field
            </button>
          </div>

          {/* Mobile add button */}
          <button
            onClick={() => setModalField(false)}
            className="sm:hidden flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-indigo-600 rounded-xl"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* â”€â”€ Content â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */}
      <div className="p-6 space-y-5">

        {/* Common fields banner */}
        {commonFields.length > 0 && (
          <div id="fl-common-banner" className="bg-white rounded-2xl ring-1 ring-amber-200 shadow-sm overflow-hidden">
            <div className="flex items-center gap-2 px-5 py-3 bg-amber-50 border-b border-amber-100">
              <Star className="h-4 w-4 text-amber-500 flex-shrink-0" />
              <p className="text-sm font-semibold text-amber-800">Common Fields</p>
              <span className="ml-1 text-xs font-bold text-amber-500 bg-amber-100 px-1.5 py-0.5 rounded-full">
                {commonFields.length}
              </span>
              <p className="text-xs text-amber-500 ml-1">â€” auto-added to every new form</p>
            </div>
            <div className="px-5 py-3 flex flex-wrap gap-2">
              {commonFields.map((f, i) => (
                <div key={f.id} className="group flex items-center gap-2 bg-slate-50 hover:bg-indigo-50 border border-slate-200 hover:border-indigo-200 rounded-xl px-3 py-2 transition-colors">
                  <span className="text-[10px] font-bold text-amber-500 w-4 text-center">{i + 1}</span>
                  <div>
                    <p className="text-xs font-semibold text-slate-700 leading-none">{f.field_label}</p>
                    <code className="text-[10px] text-slate-400 font-mono">{f.field_code}</code>
                  </div>
                  <span className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${TYPE_COLORS[f.data_type] || 'bg-slate-100 text-slate-600'}`}>
                    {f.data_type}
                  </span>
                  <button
                    onClick={() => setModalField(f)}
                    className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-indigo-600 rounded transition-all"
                  >
                    <Edit2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Fields table card */}
        <div id="fl-table-card" className="bg-white rounded-2xl shadow-sm ring-1 ring-slate-200/60 overflow-hidden">

          {/* Filter bar */}
          <div id="fl-filter-bar" className="px-5 py-3.5 border-b border-slate-100 bg-gradient-to-r from-slate-50 to-white space-y-2.5">

            {/* Row 1: search + category dropdown + common toggle */}
            <div className="flex items-center gap-2.5 flex-wrap">
              {/* Search */}
              <div id="fl-search" className="relative flex-1 min-w-48 max-w-72">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
                <input
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400 placeholder:text-slate-400 transition-all"
                  placeholder="Search by name or codeâ€¦"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                />
              </div>

              {/* Category dropdown */}
              {categories.length > 0 && (
                <div className="relative">
                  <Filter className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
                  <select
                    value={categoryFilter}
                    onChange={e => setCategoryFilter(e.target.value)}
                    className={`pl-9 pr-8 py-2 text-sm border rounded-xl appearance-none focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400 transition-all ${
                      categoryFilter
                        ? 'bg-indigo-50 border-indigo-300 text-indigo-800 font-medium'
                        : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    <option value="">All Categories</option>
                    {categories.map((c: any) => <option key={c} value={c}>{c}</option>)}
                  </select>
                  <ChevronRight className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400 rotate-90 pointer-events-none" />
                </div>
              )}

              {/* Common toggle */}
              <button
                onClick={() => setCommonOnly(v => !v)}
                className={`flex items-center gap-1.5 text-xs px-3 py-2 rounded-xl border transition-colors flex-shrink-0 ${
                  commonOnly
                    ? 'bg-amber-500 text-white border-amber-500 shadow-sm'
                    : 'bg-white text-slate-500 border-slate-200 hover:border-amber-300 hover:text-amber-600'
                }`}
              >
                <Star className="h-3 w-3" />
                Common
              </button>

              {/* Results count */}
              <span className="text-xs text-slate-400 ml-auto flex-shrink-0">
                {isFiltering
                  ? <span className="font-semibold text-indigo-600">{filtered.length}</span>
                  : <span className="font-semibold text-slate-600">{fields.length}</span>
                }
                {isFiltering && <span className="text-slate-300"> / {fields.length}</span>}
                <span className="ml-1">fields</span>
              </span>
            </div>

            {/* Row 2: type chips */}
            <div id="fl-type-chips" className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] text-slate-400 font-semibold uppercase tracking-widest shrink-0 pr-1">Type</span>
              <button
                onClick={() => setTypeFilter('')}
                className={`text-xs px-2.5 py-0.5 rounded-full border transition-colors ${
                  !typeFilter
                    ? 'bg-slate-700 text-white border-slate-700'
                    : 'bg-white text-slate-400 border-slate-200 hover:border-slate-400 hover:text-slate-700'
                }`}
              >
                All
              </button>
              {DATA_TYPES.map(t => (
                <button
                  key={t}
                  onClick={() => setTypeFilter(f => f === t ? '' : t)}
                  className={`text-xs px-2.5 py-0.5 rounded-full border transition-colors font-medium ${
                    typeFilter === t
                      ? `${TYPE_COLORS[t] || 'bg-slate-100 text-slate-700'} border-current`
                      : 'bg-white text-slate-400 border-slate-200 hover:border-slate-400 hover:text-slate-600'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          {/* Table */}
          <div id="fl-table" className="overflow-x-auto">
            <table className="min-w-full">
              <thead>
                <tr className="border-b border-slate-100">
                  <th className="px-4 py-2 text-left text-[11px] font-bold text-slate-400 uppercase tracking-widest">Field</th>
                  <th className="px-4 py-2 text-left text-[11px] font-bold text-slate-400 uppercase tracking-widest">Type</th>
                  <th className="px-4 py-2 text-left text-[11px] font-bold text-slate-400 uppercase tracking-widest">Reference</th>
                  <th className="px-4 py-2 text-left text-[11px] font-bold text-slate-400 uppercase tracking-widest">Section</th>
                  <th className="px-4 py-2 text-left text-[11px] font-bold text-slate-400 uppercase tracking-widest">Category</th>
                  <th className="px-4 py-2 text-center text-[11px] font-bold text-slate-400 uppercase tracking-widest">Req</th>
                  <th className="px-4 py-2 text-center text-[11px] font-bold text-slate-400 uppercase tracking-widest">â­</th>
                  <th className="px-4 py-2 text-right text-[11px] font-bold text-slate-400 uppercase tracking-widest">Actions</th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  <SkeletonRows />
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-20 text-center">
                      <div className="flex flex-col items-center gap-3">
                        <div className="h-14 w-14 rounded-2xl bg-slate-100 flex items-center justify-center">
                          <Database className="h-7 w-7 text-slate-300" />
                        </div>
                        <p className="text-sm font-medium text-slate-400">
                          {fields.length === 0 ? 'No fields in library yet' : 'No fields match the current filters'}
                        </p>
                        {fields.length === 0 && (
                          <button
                            onClick={() => setModalField(false)}
                            className="mt-1 px-4 py-2 text-xs font-semibold text-indigo-600 border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 rounded-xl transition-colors"
                          >
                            + Add First Field
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : filtered.map((f, idx) => (
                  <tr
                    key={f.id}
                    className={`group border-b border-slate-100 transition-colors duration-100 hover:bg-indigo-50/60 ${
                      f.is_common_field ? 'bg-amber-50/50' : idx % 2 === 0 ? 'bg-white' : 'bg-slate-100/70'
                    }`}
                  >
                    <td className="px-4 py-1">
                      <div className="flex items-baseline gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-slate-800">{f.field_label}</span>
                        <code className="text-[11px] text-slate-400 font-mono">{f.field_code}</code>
                        {f.default_value && (
                          <span className="text-[10px] text-slate-300 font-mono">= {f.default_value}</span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-1">
                      <span className={`text-[11px] px-2 py-0.5 rounded-md font-semibold ${TYPE_COLORS[f.data_type] || 'bg-slate-100 text-slate-600'}`}>
                        {f.data_type}
                      </span>
                    </td>
                    <td className="px-4 py-1">
                      {f.ref_type ? (
                        <div>
                          <span className="text-xs text-slate-600 font-medium">{f.ref_type}</span>
                          {f.ref_target && (
                            <span className="text-xs text-slate-400 font-mono"> â†’ {f.ref_target}</span>
                          )}
                          {f.ref_filter && (
                            <p className="text-[10px] text-purple-500 mt-0.5">filter: {f.ref_filter}</p>
                          )}
                        </div>
                      ) : <span className="text-slate-300 text-xs">â€”</span>}
                    </td>
                    <td className="px-4 py-1">
                      <span className="text-xs text-slate-400">{f.section_name || <span className="text-slate-300">â€”</span>}</span>
                    </td>
                    <td className="px-4 py-1">
                      {f.category
                        ? <span className="text-[11px] font-semibold text-indigo-600 bg-indigo-50 border border-indigo-100 px-2 py-0.5 rounded-md">{f.category}</span>
                        : <span className="text-slate-300 text-xs">â€”</span>
                      }
                    </td>
                    <td className="px-4 py-1 text-center">
                      {f.is_required
                        ? <Check className="h-3.5 w-3.5 text-emerald-500 mx-auto" />
                        : <span className="text-slate-200 text-xs">â€”</span>}
                    </td>
                    <td className="px-4 py-1 text-center">
                      {f.is_common_field
                        ? <Star className="h-3.5 w-3.5 text-amber-400 mx-auto fill-amber-400" />
                        : <span className="text-slate-200 text-xs">â€”</span>}
                    </td>
                    <td className="px-4 py-1 text-right">
                      <button
                        onClick={() => setModalField(f)}
                        className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-100 rounded-lg transition-all"
                        title="Edit"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {modalField !== null && (
        <FieldModal field={modalField || null} onClose={() => setModalField(null)} />
      )}
    </div>
  )
}
