/**
 * FieldConfigPanel — Full-configuration right panel for the Form Builder.
 *
 * Tabs:
 *   1. Display    — label, placeholder, help text, width, visibility
 *   2. Source     — ref_type, master/form/static/API config
 *   3. Validation — min, max, min_length, max_length, regex, cannot_exceed
 *   4. Dependencies — auto-fill, lock, hide, cascade-filter rules
 */
import React, { useState, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  Settings2, Save, Loader2, Plus, Trash2, X, Wand2,
  AlignLeft, Columns, Database, Link2, List, Globe,
  ShieldCheck, GitBranch, Code2, Calendar, Edit2, Check, Lock, EyeOff,
} from 'lucide-react'
import client from '../../core/api/client'
import { adminApi } from '../../core/api/adminApi'
import { resolveDate } from '../../engines/useFormValidation'
import CodeGroupPicker from '../shared/CodeGroupPicker'
import { MASK_TYPE_OPTIONS, MASK_PRESETS, DATA_MASK_MODES, applyInputMask, applyDisplayMask } from '../../engines/masking'
import TranslationsInput from '../i18n/TranslationsInput'

const TABS = [
  { id: 'display',   label: 'Display',    icon: AlignLeft },
  { id: 'source',    label: 'Source',     icon: Database },
  { id: 'validation',label: 'Validation', icon: ShieldCheck },
  { id: 'masking',   label: 'Masking',    icon: EyeOff },
  { id: 'deps',      label: 'Depends',    icon: GitBranch },
  { id: 'code',      label: 'Code',       icon: Code2 },
]

const REF_TYPES = [
  { value: '',            label: '— Plain input (no dropdown) —' },
  { value: 'MASTER',      label: 'Master Table (financial_years, departments…)' },
  { value: 'FORM',        label: 'Generated Form Records (another form)' },
  { value: 'STATIC',      label: 'Static Dropdown (fixed options)' },
  { value: 'API',         label: 'Custom API URL' },
  { value: 'LOOKUP',      label: 'Lookup Query (named SQL lookup)' },
  { value: 'CODE_MASTER', label: 'Code Master Group (lookup data)' },
]

const RULE_TYPES = [
  { value: 'MIN',          label: 'Minimum value',          for: ['NUMERIC','INTEGER'] },
  { value: 'MAX',          label: 'Maximum value',          for: ['NUMERIC','INTEGER'] },
  { value: 'DEFAULT_DATE', label: 'Default date (new records)', for: ['DATE'] },
  { value: 'MIN_DATE',     label: 'Minimum date',           for: ['DATE'] },
  { value: 'MAX_DATE',     label: 'Maximum date',           for: ['DATE'] },
  { value: 'MIN_LENGTH',   label: 'Minimum length (chars)', for: ['VARCHAR','TEXT'] },
  { value: 'MAX_LENGTH',   label: 'Maximum length (chars)', for: ['VARCHAR','TEXT'] },
  { value: 'REGEX',        label: 'Regex pattern',          for: ['VARCHAR','TEXT'] },
  { value: 'CANNOT_EXCEED',label: 'Cannot exceed field',    for: ['NUMERIC','INTEGER'] },
  { value: 'REQUIRED_IF',  label: 'Required if field = value', for: null },
]

const DEP_ACTIONS = [
  { value: 'AUTOFILL',       label: 'Auto-fill target from parent record' },
  { value: 'LOCK',           label: 'Lock (read-only) target field' },
  { value: 'HIDE',           label: 'Hide target when trigger has a value' },
  { value: 'SHOW',           label: 'Show target only when trigger has a value (checkbox → visible)' },
  { value: 'CASCADE_FILTER', label: 'Cascade-filter target dropdown' },
]


// ─── Small helpers ────────────────────────────────────────────────────────────

function FieldRow({ label, children }) {
  return (
    <div>
      <label className="label text-xs">{label}</label>
      {children}
    </div>
  )
}

function CheckRow({ label, checked, onChange }) {
  return (
    <label className="flex items-center gap-2 cursor-pointer">
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)}
        className="h-4 w-4 text-indigo-600 rounded border-slate-300" />
      <span className="text-sm text-slate-700">{label}</span>
    </label>
  )
}

function SearchableSelect({ value, onChange, options, placeholder = '— Select —', mono = false }) {
  const [query, setQuery] = useState('')
  const [open, setOpen]   = useState(false)
  const selected = options.find(o => o.value === value)
  const filtered = query.trim()
    ? options.filter(o => (o.label + ' ' + o.value).toLowerCase().includes(query.toLowerCase()))
    : options
  return (
    <div className="relative">
      <input
        className={`input text-sm w-full ${mono ? 'font-mono' : ''}`}
        value={open ? query : (selected?.label || '')}
        placeholder={open ? 'Search…' : placeholder}
        onFocus={() => { setOpen(true); setQuery('') }}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={e => setQuery(e.target.value)}
        autoComplete="off"
      />
      {open && (
        <div className="absolute z-50 left-0 right-0 top-full mt-0.5 bg-white border border-slate-200 rounded-md shadow-lg max-h-52 overflow-y-auto">
          {filtered.length === 0
            ? <p className="px-3 py-2 text-xs text-slate-400 italic">No matches</p>
            : filtered.map(o => (
                <div
                  key={o.value}
                  onMouseDown={() => { onChange(o.value); setOpen(false) }}
                  className={`px-3 py-1.5 text-sm cursor-pointer hover:bg-indigo-50 ${
                    o.value === value ? 'bg-indigo-50 text-indigo-700 font-semibold' : 'text-slate-700'
                  } ${mono ? 'font-mono' : ''}`}
                >
                  {o.label}
                </div>
              ))
          }
        </div>
      )}
    </div>
  )
}

// ─── Tab 1: Display ───────────────────────────────────────────────────────────

function DisplayTab({ form, set, col, onSave, isSaving, existingSections, formType, allColumns, pendingSteps = [], pendingSubSections = {}, isLinesColumn = false }: any) {
  // Enabled UI locales for the Translations widget. Fetched once from
  // /auth/config so a deployment can add a locale to LOCALES_ENABLED
  // without any frontend edit.
  const [_i18nLocales, _setI18nLocales] = useState<string[]>(['en', 'hi'])
  useEffect(() => {
    client.get('/auth/config').then(r => {
      const arr = r.data?.locales_enabled
      if (Array.isArray(arr) && arr.length) _setI18nLocales(arr)
    }).catch(() => { /* keep default */ })
  }, [])
  const DISPLAY_DIRTY = ['column_label','help_text','placeholder','col_span',
                         'is_required','show_in_form','show_in_list','is_list_filter','filter_operator',
                         'filter_option_source','filter_option_sql','filter_seeds','filter_seed_lock',
                         'is_readonly','char_case','section_name','is_encrypted',
                         'exclude_from_save','field_icon','default_value',
                         'is_multi_select','lookup_limit','ui_widget',
                         'list_wrap','bool_true_label','bool_false_label','pad_length','hide_empty_option']
  const [filterTest, setFilterTest] = useState<any>(null)   // {loading, error, columns, rows}
  const runFilterTest = async () => {
    setFilterTest({ loading: true })
    try {
      const { data } = await client.post('/grid/test-query', { sql: form.filter_option_sql || '' })
      setFilterTest({ ...data, loading: false })
    } catch (e) {
      setFilterTest({ loading: false, error: e?.response?.data?.detail || 'Query failed' })
    }
  }
  const dirty = DISPLAY_DIRTY.some(k => form[k] !== (col[k] ?? (k === 'col_span' ? 2 : k === 'section_name' ? 'Details' : false)))

  const isWizardLike = formType === 'WIZARD' || formType === 'TABBED'
  const stepLabel    = formType === 'WIZARD' ? 'Wizard Step' : 'Tab Name'
  const sn           = form.section_name || ''
  const stepPart     = sn.includes('||') ? sn.split('||')[0].trim() : sn
  const secPart      = sn.includes('||') ? sn.split('||').slice(1).join('||').trim() : ''

  const existingSteps = isWizardLike ? [...new Set([
    ...(allColumns || [])
      .map(c => { const s = c.section_name || ''; return s.includes('||') ? s.split('||')[0].trim() : s.trim() })
      .filter(Boolean),
    ...pendingSteps,
  ])] : []

  const existingSubSections = isWizardLike ? [...new Set([
    ...(allColumns || [])
      .filter(c => { const s = c.section_name || ''; return s.includes('||') && s.split('||')[0].trim() === stepPart })
      .map(c => c.section_name.split('||').slice(1).join('||').trim())
      .filter(Boolean),
    ...((pendingSubSections || {})[stepPart] || []),
  ])] : []

  const updateSN = (step, sec) =>
    set('section_name', sec.trim() ? `${step.trim()} || ${sec.trim()}` : step.trim())

  return (
    <div className="space-y-4">
      <FieldRow label="Display Label *">
        <TranslationsInput
          value={form.column_label}
          onChange={v => set('column_label', v)}
          locales={_i18nLocales}
          fromLocale="en"
          placeholder="Field label users will see"
        />
      </FieldRow>

      {!['BOOLEAN','DATE'].includes(col.data_type) && !col.ref_type && (
        <FieldRow label="Placeholder">
          <input className="input text-sm" value={form.placeholder || ''}
            onChange={e => set('placeholder', e.target.value)}
            placeholder="Hint text inside the field…" />
        </FieldRow>
      )}

      {/* Zero-pad length for numeric-code text fields (major head 4-digit, etc.).
          Adds both a maxLength cap on the input and pad-on-blur behavior. */}
      {['VARCHAR','TEXT'].includes(col.data_type) && !col.ref_type && (
        <FieldRow label="Zero-Pad Length">
          <div className="flex items-center gap-2">
            <input
              type="number" min={0} max={12} step={1}
              className="input text-sm w-24"
              value={form.pad_length ?? 0}
              onChange={e => set('pad_length', Math.max(0, Math.min(12, parseInt(e.target.value || '0'))))}
            />
            <span className="text-[10px] text-slate-500">
              0 = disabled. When set, digits shorter than this length get left-padded with zeros on blur (e.g. 5 → 0005 with 4).
            </span>
          </div>
        </FieldRow>
      )}

      {/* BOOLEAN → widget style: dropdown (default recommended) / checkbox / toggle */}
      {col.data_type === 'BOOLEAN' && (
        <>
          <FieldRow label="Widget Style">
            <select
              className="input text-sm"
              value={(form.ui_widget || 'CHECKBOX').toUpperCase()}
              onChange={e => set('ui_widget', e.target.value === 'CHECKBOX' ? null : e.target.value)}
            >
              <option value="CHECKBOX">Checkbox (compact tick — default)</option>
              <option value="SELECT">Dropdown (labelled Yes / No — easier to read)</option>
              <option value="TOGGLE">Toggle switch</option>
            </select>
          </FieldRow>
          <FieldRow label="True / False Labels">
            <div className="grid grid-cols-2 gap-2">
              <input className="input text-sm" placeholder="Yes"
                value={form.bool_true_label || ''}
                onChange={e => set('bool_true_label', e.target.value)} />
              <input className="input text-sm" placeholder="No"
                value={form.bool_false_label || ''}
                onChange={e => set('bool_false_label', e.target.value)} />
            </div>
          </FieldRow>
        </>
      )}

      {/* Dropdown affordance — hide the "— Select —" placeholder row on STATIC or
          BOOLEAN-as-dropdown fields. Tick this when a default_value is set so users
          land on that value instead of an empty placeholder. */}
      {(col.data_type === 'BOOLEAN'
        || col.ref_type === 'STATIC'
        || (Array.isArray(col.static_options) && col.static_options.length > 0)) && (
        <FieldRow label="Dropdown">
          <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              className="h-4 w-4 accent-indigo-600"
              checked={!!form.hide_empty_option}
              onChange={e => set('hide_empty_option', e.target.checked)}
            />
            <span>Hide the <strong>"— Select —"</strong> placeholder row</span>
            <span className="text-[10px] text-slate-400">— tick when you have a default value or the field is required</span>
          </label>
        </FieldRow>
      )}

      <FieldRow label="Help Text">
        <TranslationsInput
          value={form.help_text || ''}
          onChange={v => set('help_text', v)}
          locales={_i18nLocales}
          fromLocale="en"
          placeholder="Description shown below the field…"
        />
      </FieldRow>

      <FieldRow label="Field Width">
        <div className="grid grid-cols-4 gap-1.5">
          {[
            { v: 1, l: '25%' },
            { v: 2, l: '50%' },
            { v: 3, l: '75%' },
            { v: 4, l: '100%' },
          ].map(({ v, l }) => (
            <button key={v} type="button"
              disabled={isSaving}
              onClick={() => {
                set('col_span', v)
                // Auto-save immediately so width is always persisted
                onSave({ col_span: v })
              }}
              className={`flex flex-col items-center justify-center gap-0.5 py-2 rounded-lg border-2 text-xs transition-all ${
                form.col_span === v
                  ? 'border-indigo-500 bg-indigo-50 text-indigo-700 font-semibold'
                  : 'border-slate-200 text-slate-500 hover:border-slate-300 hover:text-slate-700'
              } disabled:opacity-50`}>
              {/* Visual bar indicating width */}
              <div className="w-full px-1.5 flex gap-0.5">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className={`h-1 rounded-sm flex-1 ${i < v ? (form.col_span === v ? 'bg-indigo-500' : 'bg-slate-300') : 'bg-slate-100'}`} />
                ))}
              </div>
              {l}
            </button>
          ))}
        </div>
        <p className="text-[10px] text-slate-400 mt-1">Width saves instantly when selected</p>
      </FieldRow>

      {isWizardLike ? (
        <div className="space-y-2">
          <FieldRow label={`${stepLabel} *`}>
            <select
              className="input text-sm"
              value={stepPart}
              onChange={e => updateSN(e.target.value, secPart)}
            >
              <option value="">— select {stepLabel} —</option>
              {existingSteps.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </FieldRow>
          <FieldRow label="Sub-Section (optional)">
            <select
              className="input text-sm"
              value={secPart}
              onChange={e => updateSN(stepPart, e.target.value === '__none__' ? '' : e.target.value)}
            >
              <option value="__none__">— no sub-section —</option>
              {existingSubSections.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
            {secPart && (
              <p className="text-[10px] text-slate-400 mt-0.5 font-mono">→ "{stepPart} || {secPart}"</p>
            )}
            {!secPart && stepPart && (
              <p className="text-[10px] text-slate-400 mt-0.5">Field placed directly in the step (no sub-section)</p>
            )}
          </FieldRow>
        </div>
      ) : (
        <FieldRow label="Section">
          <TranslationsInput
            value={form.section_name || 'Details'}
            onChange={v => set('section_name', v)}
            locales={_i18nLocales}
            fromLocale="en"
            placeholder="e.g. Header, Details, Remarks"
          />
          <p className="text-[10px] text-slate-400 mt-1">
            Section name (English) appears in the field library. Existing sections in this form:
            {(existingSections || []).length ? ' ' + (existingSections || []).join(', ') : ' —'}
          </p>
        </FieldRow>
      )}

      <div className="space-y-2 pt-1">
        <CheckRow label="Required field"      checked={!!form.is_required}     onChange={v => set('is_required', v)} />
        <CheckRow label="Show in form"        checked={!!form.show_in_form}    onChange={v => set('show_in_form', v)} />
        <CheckRow label={isLinesColumn ? 'Show in lines table' : 'Show in list view'} checked={!!form.show_in_list} onChange={v => set('show_in_list', v)} />
        {form.show_in_list && (
          <div className="ml-6 mt-1 space-y-2">
            <CheckRow label="Wrap long text in list" checked={form.list_wrap !== false} onChange={v => set('list_wrap', v)} />
            {!form.list_wrap && (
              <p className="text-[11px] text-slate-400 -mt-1">Off = single line; the table scrolls sideways instead of wrapping.</p>
            )}
            {col.data_type === 'BOOLEAN' && (
              <div className="grid grid-cols-2 gap-2 pt-1">
                <div>
                  <label className="text-[11px] font-medium text-slate-500">Label when true</label>
                  <input className="input mt-1 text-sm" placeholder="Yes"
                    value={form.bool_true_label || ''}
                    onChange={e => set('bool_true_label', e.target.value)} />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-slate-500">Label when false</label>
                  <input className="input mt-1 text-sm" placeholder="No"
                    value={form.bool_false_label || ''}
                    onChange={e => set('bool_false_label', e.target.value)} />
                </div>
              </div>
            )}
          </div>
        )}
        <CheckRow label="Use as list filter"  checked={!!form.is_list_filter}  onChange={v => set('is_list_filter', v)} />
        {form.is_list_filter && (
          <div className="ml-6 mt-1">
            <label className="text-xs font-medium text-slate-500">Filter match</label>
            <select
              value={form.filter_operator || 'EQ'}
              onChange={e => set('filter_operator', e.target.value)}
              className="input mt-1 text-sm"
            >
              <option value="EQ">Equals (exact / dropdown)</option>
              <option value="LIKE">Contains (text search)</option>
              <option value="BETWEEN">Between (range: from – to)</option>
              <option value="GTE">Greater than or equal (≥)</option>
              <option value="LTE">Less than or equal (≤)</option>
              <option value="IN">In list (comma separated)</option>
            </select>

            {/* Where the filter's dropdown options come from */}
            <label className="text-xs font-medium text-slate-500 mt-3 block">Filter options from</label>
            <select
              value={form.filter_option_source || ''}
              onChange={e => set('filter_option_source', e.target.value)}
              className="input mt-1 text-sm"
            >
              <option value="">Auto (from this field's type)</option>
              <option value="QUERY">Custom query (SELECT value, label …)</option>
            </select>

            {form.filter_option_source === 'QUERY' && (
              <div className="mt-2">
                <textarea rows={4} className="input font-mono text-xs resize-y"
                  placeholder={"SELECT id AS value, name AS label\nFROM customers\nORDER BY name"}
                  value={form.filter_option_sql || ''}
                  onChange={e => set('filter_option_sql', e.target.value)} />
                <div className="flex items-center gap-2 mt-1.5">
                  <button type="button" onClick={runFilterTest}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 inline-flex items-center gap-1.5">
                    {filterTest?.loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Database className="h-3.5 w-3.5" />}
                    Test query
                  </button>
                  <span className="text-[11px] text-slate-400">SELECT-only. First column is the value, second the label (or alias them <code className="bg-slate-100 px-1 rounded">value</code>/<code className="bg-slate-100 px-1 rounded">label</code>).</span>
                </div>
                {filterTest?.error && (
                  <p className="text-xs text-red-600 mt-1.5">{String(filterTest.error)}</p>
                )}
                {filterTest && !filterTest.loading && !filterTest.error && (
                  <p className="text-xs text-green-700 mt-1.5">
                    ✓ Valid — {filterTest.rows?.length ?? 0} sample row(s); columns: {(filterTest.columns || []).join(', ')}
                  </p>
                )}
              </div>
            )}

            {/* Seed this field into new records from the chosen filter value */}
            <label className="flex items-center gap-2 cursor-pointer mt-3">
              <input type="checkbox" checked={!!form.filter_seeds}
                onChange={e => set('filter_seeds', e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-pink-600" />
              <span className="text-sm text-slate-700">Seed new records with this filter's value</span>
            </label>
            {form.filter_seeds && (
              <label className="flex items-center gap-2 cursor-pointer mt-1 ml-6">
                <input type="checkbox" checked={!!form.filter_seed_lock}
                  onChange={e => set('filter_seed_lock', e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-pink-600" />
                <span className="text-xs text-slate-600">Lock the seeded field in the Add modal (read-only)</span>
              </label>
            )}
          </div>
        )}
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={!!form.is_readonly}
            onChange={e => set('is_readonly', e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-amber-500"
          />
          <span className={`text-sm ${form.is_readonly ? 'text-amber-700 font-medium' : 'text-slate-700'}`}>
            Read Only
          </span>
        </label>
        <label className="flex items-center gap-2 cursor-pointer" title="Value is excluded from the save payload — shown in form but never written to the database">
          <input
            type="checkbox"
            checked={!!form.exclude_from_save}
            onChange={e => set('exclude_from_save', e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-rose-500"
          />
          <span className={`text-sm ${form.exclude_from_save ? 'text-rose-700 font-medium' : 'text-slate-700'}`}>
            Exclude from Save
          </span>
        </label>
      </div>

      {/* Field Icon — Lucide icon shown next to the field label */}
      <div className="rounded-xl border border-slate-200 p-3 bg-slate-50">
        <p className="text-xs font-semibold text-slate-600 mb-2">Field Icon <span className="font-normal text-slate-400">(optional — shown in field label)</span></p>
        <div className="flex gap-2 items-center">
          <select
            value={form.field_icon || ''}
            onChange={e => set('field_icon', e.target.value || null)}
            className="flex-1 text-sm border border-slate-200 rounded-lg px-2 py-1.5 bg-white"
          >
            <option value="">None</option>
            <option value="Tag">Tag</option>
            <option value="UserCircle">User Circle</option>
            <option value="Hash">Hash (#)</option>
            <option value="Globe">Globe</option>
            <option value="Clock">Clock</option>
            <option value="Layers">Layers</option>
            <option value="Award">Award</option>
            <option value="Bookmark">Bookmark</option>
            <option value="ShieldCheck">Shield Check</option>
            <option value="Package">Package</option>
            <option value="Zap">Zap</option>
            <option value="BadgeCheck">Badge Check</option>
            <option value="Fingerprint">Fingerprint</option>
            <option value="Phone">Phone</option>
            <option value="MapPin">Map Pin</option>
            <option value="Calendar">Calendar</option>
            <option value="Star">Star</option>
            <option value="Info">Info</option>
            <option value="CreditCard">Credit Card</option>
            <option value="Building2">Building</option>
            <option value="DollarSign">Dollar</option>
            <option value="Briefcase">Briefcase</option>
          </select>
          {form.field_icon && (
            <span className="text-xs text-indigo-600 bg-indigo-50 px-2 py-1 rounded-md font-mono">{form.field_icon}</span>
          )}
        </div>
      </div>

      {/* Default Value — pre-filled when creating a new record */}
      <div className="rounded-xl border border-slate-200 p-3 bg-slate-50">
        <div className="flex items-center justify-between mb-2">
          <p className="text-xs font-semibold text-slate-600">
            Default Value
            <span className="font-normal text-slate-400 ml-1">(new record only)</span>
          </p>
          {form.default_value && (
            <span className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md font-mono truncate max-w-[8rem]">
              {form.default_value}
            </span>
          )}
        </div>
        <input
          type="text"
          value={form.default_value || ''}
          onChange={e => set('default_value', e.target.value)}
          placeholder="e.g. General, Active, 0…"
          className="input-base text-sm w-full"
        />
        <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
          Pre-fills this field when opening a new record. Ignored on edit.
        </p>
      </div>

      {/* Dropdown options — multi-select and fetch limit for reference fields */}
      {col.ref_type && (
        <div className="rounded-xl border border-slate-200 p-3 bg-slate-50 space-y-3">
          <p className="text-xs font-semibold text-slate-600">Dropdown Options</p>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={!!form.is_multi_select}
              onChange={e => set('is_multi_select', e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span className="text-sm text-slate-700">Multi-select</span>
          </label>
          <div className="flex items-center gap-3">
            <span className="text-xs font-medium text-slate-600 whitespace-nowrap">Fetch limit</span>
            <input
              type="number"
              min={1}
              step={10}
              placeholder="100 (default)"
              className="input w-32 text-sm"
              value={form.lookup_limit ?? ''}
              onChange={e => set('lookup_limit', e.target.value === '' ? null : parseInt(e.target.value, 10))}
            />
            <span className="text-xs text-slate-400">blank = 100</span>
          </div>
        </div>
      )}


      {/* Character case — only for free-text fields */}
      {['VARCHAR', 'TEXT'].includes(col.data_type) && !col.ref_type && (
        <FieldRow label="Character Case">
          <div className="flex rounded-lg overflow-hidden border border-slate-200 text-xs">
            {[
              { v: 'any',   l: 'Any' },
              { v: 'upper', l: 'UPPERCASE' },
              { v: 'lower', l: 'lowercase' },
            ].map(({ v, l }) => (
              <button
                key={v}
                type="button"
                onClick={() => set('char_case', v)}
                className={`flex-1 py-1.5 font-medium transition-colors border-r last:border-r-0 border-slate-200
                  ${(form.char_case || 'any') === v
                    ? 'bg-indigo-50 text-indigo-700'
                    : 'bg-white text-slate-500 hover:bg-slate-50'
                  }`}
              >
                {l}
              </button>
            ))}
          </div>
        </FieldRow>
      )}

      {/* Encrypt toggle */}
      <div
        className="rounded-xl border p-3 transition-all"
        style={{
          borderColor: form.is_encrypted ? '#f59e0b' : '#e2e8f0',
          background:  form.is_encrypted ? '#fffbeb' : '#f8fafc',
        }}
      >
        <label className="flex items-start gap-3 cursor-pointer">
          <input
            type="checkbox"
            checked={!!form.is_encrypted}
            onChange={e => set('is_encrypted', e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-amber-500 focus:ring-amber-400"
          />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5">
              <Lock className="h-3.5 w-3.5" style={{ color: form.is_encrypted ? '#f59e0b' : '#94a3b8' }} />
              <span className="text-sm font-medium" style={{ color: form.is_encrypted ? '#b45309' : '#475569' }}>
                Encrypt field data
              </span>
            </div>
            <p className="text-[11px] mt-0.5" style={{ color: form.is_encrypted ? '#92400e' : '#94a3b8' }}>
              Values stored encrypted in DB, decrypted on read. Requires <code className="font-mono">FIELD_ENCRYPTION_KEY</code> in backend .env.
              Encrypted fields cannot be searched or filtered.
            </p>
          </div>
        </label>
      </div>

      {dirty && (
        <button onClick={async () => {
          await onSave({
            column_label: form.column_label, help_text: form.help_text,
            placeholder: form.placeholder, col_span: form.col_span,
            is_required: form.is_required, show_in_form: form.show_in_form,
            show_in_list: form.show_in_list, is_list_filter: form.is_list_filter,
            filter_operator: form.filter_operator || 'EQ',
            filter_option_source: form.filter_option_source || null,
            filter_option_sql: form.filter_option_sql || null,
            filter_seeds: !!form.filter_seeds,
            filter_seed_lock: !!form.filter_seed_lock,
            is_readonly: form.is_readonly,
            exclude_from_save: !!form.exclude_from_save,
            field_icon: form.field_icon || null,
            default_value: form.default_value || null,
            char_case: form.char_case === 'any' ? null : form.char_case,
            section_name: form.section_name, is_encrypted: form.is_encrypted,
            is_multi_select: !!form.is_multi_select,
            lookup_limit: form.lookup_limit || null,
            ui_widget: form.ui_widget || null,
            pad_length: parseInt(String(form.pad_length ?? 0)) || 0,
            hide_empty_option: !!form.hide_empty_option,
            list_wrap: form.list_wrap !== false,
            bool_true_label: form.bool_true_label || null,
            bool_false_label: form.bool_false_label || null,
          })
          toast.success('Display settings saved')
        }} disabled={isSaving}
          className="btn-primary w-full flex items-center justify-center gap-2 text-sm">
          {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Save Display
        </button>
      )}
    </div>
  )
}

// Parse SELECT column aliases from a SQL string (handles nested parens)
function parseLookupColumns(sql) {
  if (!sql) return []
  const m = sql.match(/^\s*SELECT\s+([\s\S]+?)\s+FROM\s+/i)
  if (!m) return []
  const clause = m[1]
  const parts: any[] = []
  let depth = 0, current = ''
  for (const ch of clause) {
    if (ch === '(') { depth++; current += ch }
    else if (ch === ')') { depth--; current += ch }
    else if (ch === ',' && depth === 0) { parts.push(current.trim()); current = '' }
    else current += ch
  }
  if (current.trim()) parts.push(current.trim())
  return parts.map(expr => {
    const asMatch = expr.match(/\bAS\s+["']?(\w+)["']?\s*$/i)
    if (asMatch) return asMatch[1]
    const wordMatch = expr.match(/(\w+)\s*$/)
    return wordMatch ? wordMatch[1] : null
  }).filter(Boolean)
}

// ─── Tab 2: Source / Options ─────────────────────────────────────────────────

function SourceTab({ col, tableCode, onSave, isSaving, allColumns = [] }: any) {
  const [refType, setRefType]         = useState(col.ref_type || '')
  const [refTarget, setRefTarget]     = useState(col.ref_target || '')
  const [refFilter, setRefFilter]     = useState(col.ref_filter || '')
  const [refDisplay, setRefDisplay]   = useState(col.ref_display_fields || '')
  const [staticOpts, setStaticOpts]   = useState(col.static_options || [])
  const [apiUrl, setApiUrl]           = useState(col.ref_config?.url || '')
  const [apiValueKey, setApiValueKey] = useState(col.ref_config?.value_key || 'id')
  // For FORM refs default to record_number; for API refs default to display
  const [apiLabelKey, setApiLabelKey] = useState(
    col.ref_config?.label_key || (col.ref_type === 'FORM' ? 'record_number' : 'display')
  )
  const [apiSearchParam, setApiSearchParam] = useState(col.ref_config?.search_param || 'q')
  const [apiExtraParams, setApiExtraParams] = useState(
    col.ref_config?.extra_params ? JSON.stringify(col.ref_config.extra_params, null, 2) : '{}'
  )
  const [newOptValue, setNewOptValue] = useState('')
  const [newOptLabel, setNewOptLabel] = useState('')

  // LOOKUP state
  const [lookupCode, setLookupCode]       = useState(col.ref_config?.lookup_code || '')
  const [paramMappings, setParamMappings] = useState(col.ref_config?.param_mappings || [])
  const [lovPanelOpen, setLovPanelOpen]   = useState(false)
  const [lovPanel, setLovPanel]           = useState(col.ref_config?.lov_panel || {
    position: 'auto', width: 560, maxHeight: 360,
  })

  // LOV mapping state — [{src: masterCol, tgt: formFieldCode}]
  const [lovRows, setLovRows] = useState(
    Object.entries(col.lov_mapping || {}).map(([src, tgt]) => ({ src, tgt }))
  )
  const addLovRow    = () => setLovRows(r => [...r, { src: '', tgt: '' }])
  const removeLovRow = (i) => setLovRows(r => r.filter((_, idx) => idx !== i))
  const setLovRow    = (i, key, val) => setLovRows(r => r.map((row, idx) => idx === i ? { ...row, [key]: val } : row))

  // LOV display columns — [{col, label}]; backward-compatible with legacy string[]
  const normLovDisplay = (fields) =>
    (fields || []).map(f => typeof f === 'string'
      ? { col: f, label: f.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()) }
      : f)
  const [lovDisplayFields, setLovDisplayFields] = useState(
    normLovDisplay(col.ref_config?.lov_display_fields)
  )
  const toggleLovDisplay = (colName) =>
    setLovDisplayFields(prev => {
      const exists = prev.find(f => f.col === colName)
      if (exists) return prev.filter(f => f.col !== colName)
      const label = colName.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
      return [...prev, { col: colName, label }]
    })
  const updateLovDisplayLabel = (colName, label) =>
    setLovDisplayFields(prev => prev.map(f => f.col === colName ? { ...f, label } : f))

  // CODE_MASTER state — ref_target stores the children_group_id as a string
  const [codeGroupId, setCodeGroupId] = useState(
    col.ref_type === 'CODE_MASTER' ? (col.ref_target || '') : ''
  )

  const { data: genTables = [] } = useQuery({ queryKey: ['admin-tables'], queryFn: adminApi.listTables })
  const { data: masterTables = [] } = useQuery({ queryKey: ['master-tables'], queryFn: adminApi.getMasterTables, staleTime: 10_000, refetchOnWindowFocus: true })
  const { data: allLookups = [] } = useQuery({
    queryKey: ['admin-lookups'],
    queryFn: () => client.get('/lookup-admin/lookups').then(r => r.data),
  })
  const { data: codeGroups = [] } = useQuery({
    queryKey: ['cm-groups'],
    queryFn:  () => client.get('/code-master/groups').then(r => r.data),
    enabled:  refType === 'CODE_MASTER',
    staleTime: 30_000,
  })
  const { data: targetFormColumns = [] } = useQuery({
    queryKey: ['form-columns', refTarget],
    queryFn:  () => adminApi.listColumns(refTarget),
    enabled:  refType === 'FORM' && !!refTarget,
    staleTime: 30_000,
  })

  const selectedLookup = allLookups.find(l => l.lookup_code === lookupCode)
  const detectedParams = (selectedLookup?.detected_params || []).filter(p => p !== 'q')
  const lookupColumns  = parseLookupColumns(selectedLookup?.sql_template)

  // Drop stale display-field entries when the lookup SQL changes (columns renamed/removed)
  useEffect(() => {
    if (lookupColumns.length === 0) return
    setLovDisplayFields(prev => prev.filter(f => lookupColumns.includes(f.col)))
  }, [lookupColumns.join(',')])

  const updateMapping = (param, key, value) =>
    setParamMappings(prev => {
      const idx = prev.findIndex(m => m.param === param)
      if (idx >= 0) {
        const next = [...prev]
        next[idx] = { ...next[idx], [key]: value }
        return next
      }
      return [...prev, { param, source: 'form_field', source_value: '', [key]: value }]
    })

  // ID-based references store an integer key — they must sit on an INTEGER column
  const ID_REF_TYPES = ['MASTER', 'FORM', 'LOOKUP', 'CODE_MASTER']
  const needsInteger = ID_REF_TYPES.includes(refType)
  const typeMismatch = needsInteger && col.data_type !== 'INTEGER'

  const handleSave = async () => {
    if (typeMismatch) {
      toast.error(`"${col.column_label}" is ${col.data_type}. A reference stores an integer ID — change its data type to INTEGER (in DB Designer / column setup) before attaching a reference.`)
      return
    }
    const lovMapping = refType === 'LOOKUP'
      ? Object.fromEntries(lovRows.filter((r: any) => r.src.trim() && r.tgt.trim()).map((r: any) => [r.src.trim(), r.tgt.trim()]))
      : null
    const payload = {
      ref_type:           refType || null,
      ref_target:         refType === 'CODE_MASTER' ? (codeGroupId || null)
                          : refTarget || null,
      ref_filter:         refFilter || null,
      ref_display_fields: refDisplay || null,
      static_options:     refType === 'STATIC' ? staticOpts : null,
      lov_mapping:        lovMapping && Object.keys(lovMapping).length > 0 ? lovMapping : null,
      ref_config:
        refType === 'API' ? {
          url:          apiUrl,
          value_key:    apiValueKey,
          label_key:    apiLabelKey,
          search_param: apiSearchParam,
          extra_params: (() => { try { return JSON.parse(apiExtraParams) } catch { return {} } })(),
        }
        : refType === 'FORM' && (apiValueKey || apiLabelKey) ? {
          value_key: apiValueKey || 'id',
          label_key: apiLabelKey || 'record_number',
        }
        : refType === 'LOOKUP' ? {
          lookup_code:        lookupCode,
          param_mappings:     paramMappings.filter(m => m.param && m.source),
          lov_display_fields: lovDisplayFields.length > 0 ? lovDisplayFields : undefined,
          lov_panel:          lovPanel,
        }
        : null,
    }
    await onSave(payload)
    toast.success('Source config saved')
  }

  const addOption = () => {
    if (!newOptValue.trim()) return
    setStaticOpts(prev => [...prev, { value: newOptValue.trim(), label: newOptLabel.trim() || newOptValue.trim() }])
    setNewOptValue(''); setNewOptLabel('')
  }

  const removeOption = (idx) => setStaticOpts(prev => prev.filter((_, i) => i !== idx))

  return (
    <div className="space-y-4">
      <FieldRow label="Field Source Type">
        <select className="input text-sm" value={refType}
          onChange={e => {
            const v = e.target.value
            if (['MASTER','FORM','LOOKUP','CODE_MASTER'].includes(v) && col.data_type !== 'INTEGER') {
              toast.error(`This field is ${col.data_type}. Change its data type to INTEGER before attaching a reference (references store an integer ID).`)
            }
            setRefType(v)
          }}>
          {REF_TYPES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
        </select>
      </FieldRow>

      {typeMismatch && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800 flex items-start gap-2">
          <span className="font-bold">⚠</span>
          <span>
            This field's data type is <strong>{col.data_type}</strong>, but a reference stores an
            integer ID. Change the column's type to <strong>INTEGER</strong> (DB Designer → the table,
            or the column setup) first — saving is blocked until then to avoid form-save errors.
          </span>
        </div>
      )}

      {/* MASTER */}
      {refType === 'MASTER' && (
        <>
          <FieldRow label="Master Table">
            <SearchableSelect
              value={refTarget}
              onChange={setRefTarget}
              placeholder="— Select master —"
              options={['Core','Geographic','Custom'].flatMap(g =>
                masterTables.filter(m => m.group === g).map(m => ({ value: m.code, label: m.name }))
              )}
            />
          </FieldRow>
          <FieldRow label="Display Fields (comma-sep)">
            <input className="input text-sm" value={refDisplay}
              onChange={e => setRefDisplay(e.target.value)}
              placeholder="e.g. year_code,year_name" />
            <p className="text-xs text-slate-400 mt-0.5">Fields shown in the dropdown label</p>
          </FieldRow>
        </>
      )}

      {/* FORM */}
      {refType === 'FORM' && (
        <>
          <FieldRow label="Target Form">
            <SearchableSelect
              value={refTarget}
              onChange={setRefTarget}
              placeholder="— Select form —"
              options={genTables.filter(t => t.table_code !== tableCode).map(t => ({ value: t.table_code, label: t.display_name }))}
            />
          </FieldRow>
          <FieldRow label="Status Filter">
            <input className="input text-sm" value={refFilter}
              onChange={e => setRefFilter(e.target.value)}
              placeholder="e.g. APPROVED" />
            <p className="text-xs text-slate-400 mt-0.5">Only show records with this status</p>
          </FieldRow>
          <div className="bg-slate-50 rounded-lg p-3 space-y-3 border border-slate-200">
            <p className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
              Dropdown Display Config
            </p>
            <FieldRow label="Value Key">
              <input className="input text-sm font-mono" value={apiValueKey}
                onChange={e => setApiValueKey(e.target.value)}
                placeholder="id" />
              <p className="text-xs text-slate-400 mt-0.5">Field used as the stored value (default: <code className="bg-slate-100 px-1 rounded">id</code>)</p>
            </FieldRow>
            <FieldRow label="Label Key">
              {targetFormColumns.length > 0 ? (
                <SearchableSelect
                  value={apiLabelKey}
                  onChange={setApiLabelKey}
                  placeholder="— select column —"
                  mono
                  options={targetFormColumns.map(c => ({ value: c.column_code, label: c.column_code }))}
                />
              ) : (
                <input className="input text-sm font-mono" value={apiLabelKey}
                  onChange={e => setApiLabelKey(e.target.value)}
                  placeholder="record_number" />
              )}
              <p className="text-xs text-slate-400 mt-0.5">Field shown in the dropdown label.</p>
            </FieldRow>
          </div>
        </>
      )}

      {/* STATIC */}
      {refType === 'STATIC' && (
        <div>
          <label className="label text-xs">Options</label>
          <div className="border border-slate-200 rounded-lg overflow-hidden mb-2">
            {staticOpts.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-3">No options yet</p>
            ) : (
              <table className="min-w-full">
                <thead><tr className="bg-slate-50 border-b border-slate-100">
                  <th className="px-2 py-1 text-xs text-slate-500 text-left">Value</th>
                  <th className="px-2 py-1 text-xs text-slate-500 text-left">Label</th>
                  <th className="px-2 py-1 w-6" />
                </tr></thead>
                <tbody className="divide-y divide-slate-50">
                  {staticOpts.map((opt, i) => (
                    <tr key={i}>
                      <td className="px-2 py-1 text-xs font-mono text-slate-700">{opt.value}</td>
                      <td className="px-2 py-1 text-xs text-slate-700">{opt.label}</td>
                      <td className="px-2 py-1">
                        <button onClick={() => removeOption(i)}
                          className="text-slate-300 hover:text-red-500">
                          <X className="h-3 w-3" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <div className="flex gap-2">
            <input className="input text-xs flex-1" value={newOptValue}
              onChange={e => setNewOptValue(e.target.value)} placeholder="value (key)" />
            <input className="input text-xs flex-1" value={newOptLabel}
              onChange={e => setNewOptLabel(e.target.value)} placeholder="label (shown)" />
            <button onClick={addOption} className="btn-primary text-xs px-2 py-1 flex items-center gap-1">
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* API */}
      {refType === 'API' && (
        <div className="space-y-3">
          <FieldRow label="API URL">
            <input className="input text-sm font-mono" value={apiUrl}
              onChange={e => setApiUrl(e.target.value)}
              placeholder="/api/masters/financial_years/lookup" />
            <p className="text-xs text-slate-400 mt-0.5">Relative URL. Must return a JSON array.</p>
          </FieldRow>
          <div className="grid grid-cols-2 gap-2">
            <FieldRow label="Value Key">
              <input className="input text-sm font-mono" value={apiValueKey}
                onChange={e => setApiValueKey(e.target.value)} placeholder="id" />
            </FieldRow>
            <FieldRow label="Label Key">
              <input className="input text-sm font-mono" value={apiLabelKey}
                onChange={e => setApiLabelKey(e.target.value)} placeholder="display" />
            </FieldRow>
          </div>
          <FieldRow label="Search Query Param">
            <input className="input text-sm font-mono" value={apiSearchParam}
              onChange={e => setApiSearchParam(e.target.value)} placeholder="q" />
          </FieldRow>
          <FieldRow label="Extra Params (JSON)">
            <textarea className="input text-xs font-mono" rows={3} value={apiExtraParams}
              onChange={e => setApiExtraParams(e.target.value)} />
            <p className="text-xs text-slate-400 mt-0.5">Fixed params always appended to the URL</p>
          </FieldRow>
        </div>
      )}

      {/* LOOKUP */}
      {refType === 'LOOKUP' && (
        <div className="space-y-3">
          <FieldRow label="Lookup Query">
            <SearchableSelect
              value={lookupCode}
              onChange={setLookupCode}
              placeholder="— Select lookup —"
              options={allLookups.filter(l => l.is_active).map(l => ({ value: l.lookup_code, label: l.display_name }))}
            />
            <p className="text-xs text-slate-400 mt-0.5">Managed in Admin → Lookup Designer</p>
          </FieldRow>

          {lookupCode && detectedParams.length === 0 && (
            <p className="text-xs text-slate-400 text-center py-2">
              No extra parameters (besides <code className="bg-slate-100 px-1 rounded font-mono">:q</code> for search).
            </p>
          )}

          {lookupCode && detectedParams.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Parameter Mappings</p>
              <p className="text-xs text-slate-400">
                Map each SQL <code className="bg-slate-100 px-1 rounded font-mono">:param</code> to a value source.
              </p>
              {detectedParams.map(param => {
                const mapping = paramMappings.find(m => m.param === param) || { param, source: 'form_field', source_value: '' }
                return (
                  <div key={param} className="bg-slate-50 rounded-lg p-2.5 space-y-2 border border-slate-200">
                    <p className="text-xs font-mono text-indigo-700">:{param}</p>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[10px] text-slate-500 mb-1 block">Source</label>
                        <select className="input text-xs" value={mapping.source}
                          onChange={e => updateMapping(param, 'source', e.target.value)}>
                          <option value="form_field">Form Field</option>
                          <option value="current_user">Current User</option>
                          <option value="fixed">Fixed Value</option>
                          <option value="today">Today's Date</option>
                        </select>
                      </div>
                      {mapping.source !== 'today' && (
                        <div>
                          <label className="text-[10px] text-slate-500 mb-1 block">Value</label>
                          {mapping.source === 'form_field' ? (
                            <select className="input text-xs font-mono" value={mapping.source_value}
                              onChange={e => updateMapping(param, 'source_value', e.target.value)}>
                              <option value="">— field —</option>
                              {allColumns.map(c => (
                                <option key={c.column_code} value={c.column_code}>{c.column_code}</option>
                              ))}
                            </select>
                          ) : mapping.source === 'current_user' ? (
                            <select className="input text-xs font-mono" value={mapping.source_value}
                              onChange={e => updateMapping(param, 'source_value', e.target.value)}>
                              <option value="">— attribute —</option>
                              <option value="id">user.id</option>
                              <option value="department_id">user.department_id</option>
                              <option value="office_id">user.office_id</option>
                              <option value="full_name">user.full_name</option>
                            </select>
                          ) : (
                            <input className="input text-xs font-mono" value={mapping.source_value}
                              onChange={e => updateMapping(param, 'source_value', e.target.value)}
                              placeholder="fixed value" />
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          {/* LOV Configuration button */}
          {lookupCode && (
            <button
              type="button"
              onClick={() => setLovPanelOpen(true)}
              className="w-full flex items-center justify-between px-3 py-2.5 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 transition-colors"
            >
              <span className="flex items-center gap-2 text-sm font-medium text-indigo-700">
                <Wand2 className="h-4 w-4" />
                LOV Configuration
              </span>
              <span className="text-xs text-indigo-400">
                {[
                  lovRows.filter(r => r.src && r.tgt).length > 0
                    && `${lovRows.filter(r => r.src && r.tgt).length} auto-fill`,
                  lovDisplayFields.length > 0
                    && `${lovDisplayFields.length} col${lovDisplayFields.length !== 1 ? 's' : ''}`,
                ].filter(Boolean).join(' · ') || 'Not configured'}
              </span>
            </button>
          )}
        </div>
      )}

      {/* ── LOV Config slide-over panel ──────────────────────────────────── */}
      {lovPanelOpen && (
        <div className="fixed inset-0 z-[10000] flex">
          {/* Backdrop */}
          <div className="absolute inset-0 bg-black/40" onClick={() => setLovPanelOpen(false)} />

          {/* Panel */}
          <div className="relative ml-auto h-full w-[500px] bg-white shadow-2xl flex flex-col">
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b bg-slate-50 flex-shrink-0">
              <div>
                <h3 className="font-semibold text-slate-800 flex items-center gap-2">
                  <Wand2 className="h-4 w-4 text-indigo-600" />
                  LOV Configuration
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Lookup: <span className="font-mono text-indigo-700">{lookupCode}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLovPanelOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Scrollable content */}
            <div className="flex-1 overflow-y-auto p-5 space-y-6">

              {/* ── Panel Settings ───────────────────────────────── */}
              <div className="space-y-3">
                <h4 className="text-sm font-semibold text-slate-700">Panel Settings</h4>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide block mb-1">Position</label>
                    <select
                      className="input text-xs"
                      value={lovPanel.position || 'auto'}
                      onChange={e => setLovPanel(p => ({ ...p, position: e.target.value }))}
                    >
                      <option value="auto">Auto</option>
                      <option value="right">Right</option>
                      <option value="left">Left</option>
                      <option value="below">Below</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide block mb-1">Width (px)</label>
                    <input
                      type="number"
                      className="input text-xs"
                      min={300}
                      max={1200}
                      step={20}
                      value={lovPanel.width || 560}
                      onChange={e => setLovPanel(p => ({ ...p, width: Number(e.target.value) }))}
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide block mb-1">Max Height (px)</label>
                    <input
                      type="number"
                      className="input text-xs"
                      min={200}
                      max={800}
                      step={20}
                      value={lovPanel.maxHeight || 360}
                      onChange={e => setLovPanel(p => ({ ...p, maxHeight: Number(e.target.value) }))}
                    />
                  </div>
                </div>
                <p className="text-[11px] text-slate-400">
                  Auto chooses whichever side has more room. Data exceeding max height scrolls inside the grid.
                </p>
              </div>

              {/* ── Grid Display Columns ─────────────────────────── */}
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-700">Grid Display Columns</h4>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Tick columns to show in the LOV grid panel. Leave all unchecked to use a simple dropdown instead.
                    </p>
                  </div>
                  {lovDisplayFields.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setLovDisplayFields([])}
                      className="flex-shrink-0 text-xs text-red-500 hover:text-red-700 border border-red-200 hover:border-red-400 px-2 py-1 rounded-lg transition-colors"
                    >
                      Use as Dropdown
                    </button>
                  )}
                </div>
                {lookupColumns.filter(c => c !== 'id').length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-5 bg-slate-50 rounded-lg border border-dashed border-slate-200">
                    Select a lookup query first to see available columns
                  </p>
                ) : (
                  <div className="bg-slate-50 rounded-lg border border-slate-200 overflow-hidden">
                    <div className="grid grid-cols-[24px_1fr_1fr] gap-3 px-3 py-2 text-[10px] font-semibold text-slate-400 uppercase tracking-wide border-b border-slate-200 bg-white">
                      <span />
                      <span>Column</span>
                      <span>Header Label</span>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {lookupColumns.filter(c => c !== 'id').map(c => {
                        const entry = lovDisplayFields.find(f => f.col === c)
                        return (
                          <div key={c} className="grid grid-cols-[24px_1fr_1fr] gap-3 items-center px-3 py-2">
                            <input
                              type="checkbox"
                              checked={!!entry}
                              onChange={() => toggleLovDisplay(c)}
                              className="h-3.5 w-3.5 text-indigo-600 rounded border-slate-300"
                            />
                            <span className="text-xs font-mono text-slate-600 truncate">{c}</span>
                            {entry ? (
                              <input
                                type="text"
                                value={entry.label}
                                onChange={e => updateLovDisplayLabel(c, e.target.value)}
                                placeholder="Header…"
                                className="input text-xs py-1"
                              />
                            ) : (
                              <span className="text-xs text-slate-300 italic">—</span>
                            )}
                          </div>
                        )
                      })}
                    </div>
                    {lovDisplayFields.length > 0 && (
                      <div className="px-3 py-2 border-t border-slate-200 bg-white">
                        <p className="text-[11px] text-indigo-600">
                          Grid: {lovDisplayFields.map(f => f.label || f.col).join(' | ')}
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* ── Auto-Fill Mapping ────────────────────────────── */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-700">Auto-Fill Mapping</h4>
                    <p className="text-xs text-slate-400 mt-0.5">
                      On selection, copy lookup columns into other form fields automatically.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {lovRows.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setLovRows([])}
                        className="text-xs text-red-500 hover:text-red-700 font-medium"
                      >
                        Clear all
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={addLovRow}
                      className="flex items-center gap-1 text-xs text-indigo-600 hover:text-indigo-800 font-medium"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add
                    </button>
                  </div>
                </div>

                {lovRows.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-5 bg-slate-50 rounded-lg border border-dashed border-slate-200">
                    No rules yet — click Add to create one
                  </p>
                ) : (
                  <div className="bg-slate-50 rounded-lg border border-slate-200 overflow-hidden">
                    <div className="grid grid-cols-[1fr_1fr_28px] gap-2 px-3 py-2 text-[10px] font-semibold text-slate-400 uppercase tracking-wide border-b border-slate-200 bg-white">
                      <span>Lookup Column</span>
                      <span>Fill Into Field</span>
                      <span />
                    </div>
                    <div className="divide-y divide-slate-100">
                      {lovRows.map((row, i) => (
                        <div key={i} className="grid grid-cols-[1fr_1fr_28px] gap-2 items-center px-3 py-2">
                          {lookupColumns.length > 0 ? (
                            <select
                              className="input text-xs font-mono py-1"
                              value={row.src}
                              onChange={e => setLovRow(i, 'src', e.target.value)}
                            >
                              <option value="">— Column —</option>
                              {lookupColumns.map(c => <option key={c} value={c}>{c}</option>)}
                            </select>
                          ) : (
                            <input
                              className="input text-xs font-mono py-1"
                              value={row.src}
                              onChange={e => setLovRow(i, 'src', e.target.value)}
                              placeholder="column name"
                            />
                          )}
                          <select
                            className="input text-xs py-1"
                            value={(row as any).tgt}
                            onChange={e => setLovRow(i, 'tgt', e.target.value)}
                          >
                            <option value="">— Field —</option>
                            {allColumns.filter(c => c.column_code !== col.column_code).map(c => (
                              <option key={c.column_code} value={c.column_code}>{c.column_label}</option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => removeLovRow(i)}
                            className="flex items-center justify-center text-slate-400 hover:text-red-500 rounded"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Footer */}
            <div className="px-5 py-4 border-t bg-slate-50 flex-shrink-0">
              <button
                type="button"
                onClick={() => setLovPanelOpen(false)}
                className="w-full btn-primary text-sm py-2"
              >
                Done
              </button>
              <p className="text-[11px] text-slate-400 text-center mt-2">
                Changes are saved when you click Save Source Config
              </p>
            </div>
          </div>
        </div>
      )}

      {/* CODE_MASTER */}
      {refType === 'CODE_MASTER' && (
        <div className="space-y-2">
          <label className="label text-xs">Code Master Group</label>
          <CodeGroupPicker
            groups={codeGroups}
            value={codeGroupId}
            onChange={setCodeGroupId}
          />
          {codeGroupId && (
            <p className="text-[10px] font-mono rounded px-2 py-1"
              style={{ background: '#e0e7ff', color: '#4338ca' }}>
              GET /api/code-master/by-group/{codeGroupId}
            </p>
          )}
        </div>
      )}

      <button onClick={handleSave} disabled={isSaving}
        className="btn-primary w-full flex items-center justify-center gap-2 text-sm">
        {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
        Save Source Config
      </button>
    </div>
  )
}

// ─── Date Rule Input ─────────────────────────────────────────────────────────

const DATE_PRESETS = [
  { label: 'Today',    value: 'today' },
  { label: '−1d',     value: 'today-1' },
  { label: '−3d',     value: 'today-3' },
  { label: '−7d',     value: 'today-7' },
  { label: '−30d',    value: 'today-30' },
  { label: '+1d',     value: 'today+1' },
  { label: '+3d',     value: 'today+3' },
  { label: '+7d',     value: 'today+7' },
  { label: '+30d',    value: 'today+30' },
]

function DateRuleInput({ value, onChange }) {
  const resolved = resolveDate(value)

  return (
    <div className="space-y-2">
      <label className="label text-xs flex items-center gap-1.5">
        <Calendar className="h-3.5 w-3.5 text-slate-400" />
        Date Config
      </label>

      {/* Preset quick-select */}
      <div className="flex flex-wrap gap-1">
        {DATE_PRESETS.map(p => (
          <button key={p.value} type="button"
            onClick={() => onChange(p.value)}
            className={`px-2 py-0.5 text-xs rounded border transition-colors ${
              value === p.value
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-400 hover:text-indigo-600'
            }`}>
            {p.label}
          </button>
        ))}
      </div>

      {/* Free-text input for specific date or custom offset */}
      <input
        className="input text-sm font-mono"
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder="today, today-3, today+7, or 2024-01-01"
      />

      {/* Live preview */}
      {resolved && (
        <p className="text-xs text-indigo-600 flex items-center gap-1">
          <Calendar className="h-3 w-3" />
          Resolves to: <span className="font-mono font-semibold">{resolved}</span>
        </p>
      )}

      <p className="text-[10px] text-slate-400 leading-relaxed">
        Use <code className="bg-slate-100 px-1 rounded">today</code> for today,{' '}
        <code className="bg-slate-100 px-1 rounded">today-N</code> / <code className="bg-slate-100 px-1 rounded">today+N</code> for relative days,
        or a fixed date like <code className="bg-slate-100 px-1 rounded">2024-04-01</code>.
      </p>
    </div>
  )
}

// ─── Regex presets ───────────────────────────────────────────────────────────

const REGEX_PRESET_GROUPS = [
  {
    label: 'Indian IDs',
    options: [
      { label: 'PAN Card',          regex: '^[A-Z]{5}[0-9]{4}[A-Z]$',                                                              error: 'Enter a valid PAN number (e.g. ABCDE1234F)' },
      { label: 'Aadhaar',           regex: '^[2-9][0-9]{11}$',                                                                      error: 'Enter a valid 12-digit Aadhaar number' },
      { label: 'Voter ID',          regex: '^[A-Z]{3}[0-9]{7}$',                                                                    error: 'Enter a valid Voter ID' },
      { label: 'Passport',          regex: '^[A-PR-WY][1-9][0-9]{7}$',                                                             error: 'Enter a valid Indian passport number' },
      { label: 'Driving Licence',   regex: '^[A-Z]{2}[0-9]{2}(19|20)[0-9]{2}[0-9]{7}$',                                           error: 'Enter a valid driving licence number' },
    ],
  },
  {
    label: 'Indian Finance',
    options: [
      { label: 'GST Number',        regex: '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$',                                   error: 'Enter a valid 15-character GST number' },
      { label: 'IFSC Code',         regex: '^[A-Z]{4}0[A-Z0-9]{6}$',                                                               error: 'Enter a valid 11-character IFSC code (e.g. SBIN0001234)' },
      { label: 'TAN',               regex: '^[A-Z]{4}[0-9]{5}[A-Z]$',                                                              error: 'Enter a valid TAN number' },
      { label: 'Bank Account',      regex: '^[0-9]{9,18}$',                                                                         error: 'Enter a valid bank account number (9–18 digits)' },
      { label: 'UPI ID',            regex: '^[a-zA-Z0-9._-]+@[a-zA-Z]{3,}$',                                                       error: 'Enter a valid UPI ID (e.g. name@okaxis)' },
      { label: 'PIN Code',          regex: '^[1-9][0-9]{5}$',                                                                       error: 'Enter a valid 6-digit PIN code' },
    ],
  },
  {
    label: 'Contact',
    options: [
      { label: 'Mobile (India)',     regex: '^[6-9][0-9]{9}$',                                                                      error: 'Enter a valid 10-digit mobile number (starts with 6–9)' },
      { label: 'Mobile with +91',   regex: '^(\\+91|91|0)?[6-9][0-9]{9}$',                                                         error: 'Enter a valid Indian mobile number' },
      { label: 'Email',             regex: '^[a-zA-Z0-9._%+\\-]+@[a-zA-Z0-9.\\-]+\\.[a-zA-Z]{2,}$',                               error: 'Enter a valid email address' },
      { label: 'URL (http/https)',  regex: '^https?:\\/\\/[^\\s/$.?#].[^\\s]*$',                                                    error: 'Enter a valid URL starting with http:// or https://' },
    ],
  },
  {
    label: 'Text',
    options: [
      { label: 'Alpha only',        regex: '^[A-Za-z]+$',                                                                           error: 'Only letters are allowed' },
      { label: 'Alpha + spaces',    regex: '^[A-Za-z ]+$',                                                                          error: 'Only letters and spaces are allowed (no numbers or symbols)' },
      { label: 'Uppercase only',    regex: '^[A-Z]+$',                                                                              error: 'Only uppercase letters are allowed' },
      { label: 'Alphanumeric',      regex: '^[A-Za-z0-9]+$',                                                                        error: 'Only letters and numbers are allowed' },
      { label: 'No special chars',  regex: '^[A-Za-z0-9 ]+$',                                                                       error: 'Special characters are not allowed' },
      { label: 'Slug / Code',       regex: '^[a-z0-9_]+$',                                                                          error: 'Only lowercase letters, numbers, and underscores are allowed' },
    ],
  },
  {
    label: 'Numbers',
    options: [
      { label: 'Integer',           regex: '^[0-9]+$',                                                                              error: 'Enter a valid whole number' },
      { label: 'Decimal',           regex: '^[0-9]+(\\.[0-9]+)?$',                                                                  error: 'Enter a valid number' },
      { label: 'Amount (2 dp)',     regex: '^[0-9]+(\\.[0-9]{1,2})?$',                                                              error: 'Enter a valid amount (up to 2 decimal places)' },
      { label: 'Percentage 0–100',  regex: '^(100(\\.0{1,2})?|[0-9]{1,2}(\\.[0-9]{1,2})?)$',                                       error: 'Enter a percentage between 0 and 100' },
    ],
  },
  {
    label: 'Date',
    options: [
      { label: 'Date DD/MM/YYYY',   regex: '^(0[1-9]|[12][0-9]|3[01])/(0[1-9]|1[0-2])/[0-9]{4}$',                                error: 'Enter a valid date in DD/MM/YYYY format' },
      { label: 'Date YYYY-MM-DD',   regex: '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$',                                error: 'Enter a valid date in YYYY-MM-DD format' },
    ],
  },
]

// ─── Tab 3: Validation ───────────────────────────────────────────────────────

function ValidationTab({ col, tableCode }) {
  const qc = useQueryClient()

  const { data: rules = [] } = useQuery({
    queryKey: ['validations', tableCode, col.column_code],
    queryFn: () => client.get(`/field-config/tables/${tableCode}/validations`).then(r =>
      r.data.filter(v => v.column_code === col.column_code)
    ),
  })

  const [form, setForm] = useState({ rule_type: 'MIN', rule_value: '', error_message: '' })
  const [testValue, setTestValue] = useState('')
  const [selectedPreset, setSelectedPreset] = useState('')
  const [aiOpen, setAiOpen] = useState(false)
  const [aiPrompt, setAiPrompt] = useState('')
  const [aiLoading, setAiLoading] = useState(false)
  const [aiError, setAiError] = useState('')
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const generateRegex = async () => {
    if (!aiPrompt.trim()) return
    setAiLoading(true); setAiError('')
    try {
      const res = await client.post('/admin/ai/regex', { description: aiPrompt, field_label: col.column_label })
      set('rule_value', res.data.regex)
      set('error_message', res.data.error_message)
      setSelectedPreset('')
    } catch (e) {
      setAiError(e.response?.data?.detail || 'AI request failed')
    } finally {
      setAiLoading(false)
    }
  }

  // Live regex test
  let regexMatch: any = null
  if (form.rule_type === 'REGEX' && form.rule_value && testValue) {
    try { regexMatch = new RegExp(form.rule_value).test(testValue) } catch { regexMatch = null }
  }

  const addMutation = useMutation({
    mutationFn: (data: any) => client.post(`/field-config/tables/${tableCode}/validations`, data).then(r => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['validations', tableCode, col.column_code] })
      setForm({ rule_type: 'MIN', rule_value: '', error_message: '' })
      toast.success('Validation rule added')
    },
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Failed to add rule'),
  })

  const delMutation = useMutation({
    mutationFn: (id: any) => client.delete(`/field-config/tables/${tableCode}/validations/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['validations', tableCode, col.column_code] }),
  })

  const availableRules = RULE_TYPES.filter(r => !r.for || r.for.includes(col.data_type))

  const RULE_LABELS = Object.fromEntries(RULE_TYPES.map(r => [r.value, r.label]))

  return (
    <div className="space-y-4">
      {/* Existing rules */}
      {rules.length > 0 && (
        <div className="space-y-2">
          {rules.map(r => (
            <div key={r.id} className="flex items-start justify-between gap-2 bg-slate-50 rounded-lg p-2.5">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-700">{RULE_LABELS[r.rule_type] || r.rule_type}</p>
                <p className="text-xs text-slate-500 font-mono">{r.rule_value}</p>
                {r.error_message && <p className="text-xs text-red-400">{r.error_message}</p>}
              </div>
              <button onClick={() => delMutation.mutate(r.id)}
                className="text-slate-300 hover:text-red-500 flex-shrink-0">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {rules.length === 0 && (
        <p className="text-xs text-slate-400 text-center py-2">No validation rules yet</p>
      )}

      {/* Add new rule */}
      <div className="border-t border-slate-100 pt-4 space-y-3">
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Add Rule</p>

        <FieldRow label="Rule Type">
          <select className="input text-sm" value={form.rule_type} onChange={e => set('rule_type', e.target.value)}>
            {availableRules.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
          </select>
        </FieldRow>

        {(form.rule_type === 'MIN_DATE' || form.rule_type === 'MAX_DATE' || form.rule_type === 'DEFAULT_DATE') ? (
          <DateRuleInput value={form.rule_value} onChange={v => set('rule_value', v)} />
        ) : form.rule_type === 'REGEX' ? (
          <div className="space-y-3">
            {/* Preset picker */}
            <FieldRow label="Quick Preset">
              <select
                className="input text-sm"
                value={selectedPreset}
                onChange={e => {
                  const all = REGEX_PRESET_GROUPS.flatMap(g => g.options)
                  const preset = all.find(p => p.regex === e.target.value)
                  if (preset) {
                    setSelectedPreset(e.target.value)
                    set('rule_value', preset.regex)
                    set('error_message', preset.error)
                    setTestValue('')
                  }
                }}
              >
                <option value="">— Pick a common pattern —</option>
                {REGEX_PRESET_GROUPS.map(group => (
                  <optgroup key={group.label} label={group.label}>
                    {group.options.map(opt => (
                      <option key={opt.regex} value={opt.regex}>{opt.label}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </FieldRow>

            {/* AI prompt — collapsed by default */}
            <div>
              <button
                onClick={() => { setAiOpen(o => !o); setAiError('') }}
                className="flex items-center gap-1.5 text-[11px] font-medium text-violet-600 hover:text-violet-800"
              >
                <span>✦</span>
                <span>{aiOpen ? 'Hide AI generator' : 'Generate with AI'}</span>
              </button>

              {aiOpen && (
                <div className="mt-2 rounded-lg border border-violet-200 bg-violet-50 p-3 space-y-2">
                  <textarea
                    autoFocus
                    className="w-full border border-violet-200 rounded-md px-2.5 py-1.5 text-xs bg-white resize-none focus:outline-none focus:border-violet-400 placeholder-slate-400"
                    rows={2}
                    value={aiPrompt}
                    onChange={e => setAiPrompt(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) generateRegex() }}
                    placeholder={"Describe what you need, e.g. \"Indian mobile number starting with 6–9, exactly 10 digits\""}
                  />
                  {aiError && <p className="text-[10px] text-red-500">{aiError}</p>}
                  <button
                    onClick={generateRegex}
                    disabled={aiLoading || !aiPrompt.trim()}
                    className="flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium bg-violet-600 text-white hover:bg-violet-700 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {aiLoading
                      ? <><Loader2 className="h-3 w-3 animate-spin" /> Generating…</>
                      : <>✦ Generate regex</>}
                  </button>
                </div>
              )}
            </div>

            {/* Pattern input */}
            <FieldRow label="Regex Pattern *">
              <input
                className="input text-sm font-mono"
                value={form.rule_value}
                onChange={e => { set('rule_value', e.target.value); setTestValue(''); setSelectedPreset('') }}
                placeholder="^[A-Z]{5}[0-9]{4}[A-Z]$"
              />
            </FieldRow>

            {/* Live tester */}
            <div className="p-3 rounded-lg border border-slate-200 bg-slate-50 space-y-2">
              <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Live Test</p>
              <input
                className="input text-sm font-mono"
                value={testValue}
                onChange={e => setTestValue(e.target.value)}
                placeholder="Type a sample value to test the pattern…"
              />
              {testValue && form.rule_value && (
                <p className={`text-xs font-semibold flex items-center gap-1.5 ${
                  regexMatch === true  ? 'text-green-600' :
                  regexMatch === false ? 'text-red-500'   : 'text-slate-400'
                }`}>
                  {regexMatch === true  ? '✓ Match — value passes validation' :
                   regexMatch === false ? '✗ No match — value would be rejected' :
                   '⚠ Invalid regex'}
                </p>
              )}
            </div>

            {/* Error message */}
            <FieldRow label="Error Message">
              <input className="input text-sm" value={form.error_message}
                onChange={e => set('error_message', e.target.value)}
                placeholder="e.g. Enter a valid PAN number" />
              <p className="text-[10px] text-slate-400 mt-1">Shown to the user when the value doesn't match</p>
            </FieldRow>
          </div>
        ) : (
          <FieldRow label={
            form.rule_type === 'CANNOT_EXCEED' ? 'Target Field Code' :
            form.rule_type === 'REQUIRED_IF'   ? 'Field Code = Value (e.g. status=SUBMITTED)' :
            'Value'
          }>
            <input className="input text-sm font-mono" value={form.rule_value}
              onChange={e => set('rule_value', e.target.value)}
              placeholder={
                form.rule_type === 'MIN'          ? '0' :
                form.rule_type === 'MAX'          ? '9999999' :
                form.rule_type === 'CANNOT_EXCEED'? 'parent_amount' :
                form.rule_type === 'REQUIRED_IF'  ? 'status=SUBMITTED' :
                'Enter value'
              } />
          </FieldRow>
        )}

        {form.rule_type !== 'REGEX' && form.rule_type !== 'DEFAULT_DATE' && (
          <FieldRow label="Custom Error Message (optional)">
            <input className="input text-sm" value={form.error_message}
              onChange={e => set('error_message', e.target.value)}
              placeholder="Leave blank for default message" />
          </FieldRow>
        )}

        <button
          onClick={() => addMutation.mutate({ column_code: col.column_code, ...form })}
          disabled={addMutation.isPending || !form.rule_value}
          className="btn-primary w-full flex items-center justify-center gap-2 text-sm disabled:opacity-50">
          {addMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
          Add Rule
        </button>
      </div>
    </div>
  )
}

// ─── Tab 4: Dependencies ─────────────────────────────────────────────────────

function DependenciesTab({ col, tableCode, allColumns }) {
  const qc = useQueryClient()

  const { data: allDeps = [] } = useQuery({
    queryKey: ['dependencies', tableCode],
    queryFn: () => client.get(`/field-config/tables/${tableCode}/dependencies`).then(r => r.data),
  })

  const myDeps = allDeps.filter(d => d.source_column === col.column_code || d.target_column === col.column_code)

  // Add form
  const [form, setForm] = useState({
    source_column: col.column_code, target_column: '', action: 'AUTOFILL', source_field: '',
  })
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  // Edit state
  const [editingId, setEditingId]   = useState<any>(null)
  const [editForm, setEditForm]     = useState<any>({})
  const setE = (k, v) => setEditForm(f => ({ ...f, [k]: v }))

  const startEdit = (dep) => {
    setEditingId(dep.id)
    setEditForm({ source_column: dep.source_column, target_column: dep.target_column, action: dep.action, source_field: dep.source_field || '' })
  }
  const cancelEdit = () => { setEditingId(null); setEditForm({}) }

  const addMutation = useMutation({
    mutationFn: (data: any) => client.post(`/field-config/tables/${tableCode}/dependencies`, data).then(r => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['dependencies', tableCode] })
      setForm({ source_column: col.column_code, target_column: '', action: 'AUTOFILL', source_field: '' })
      toast.success('Dependency added')
    },
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Failed to add dependency'),
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: any) => client.put(`/field-config/tables/${tableCode}/dependencies/${id}`, data).then(r => r.data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['dependencies', tableCode] }); cancelEdit(); toast.success('Dependency updated') },
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Failed to update dependency'),
  })

  const delMutation = useMutation({
    mutationFn: (id: any) => client.delete(`/field-config/tables/${tableCode}/dependencies/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['dependencies', tableCode] }),
  })

  const otherColumns    = allColumns.filter(c => c.column_code !== col.column_code)
  const ACTION_LABELS   = Object.fromEntries(DEP_ACTIONS.map(a => [a.value, a.label]))

  return (
    <div className="space-y-4">
      {/* Existing rules */}
      {myDeps.length > 0 && (
        <div className="space-y-2">
          {myDeps.map(dep => (
            <div key={dep.id} className={`rounded-lg border ${editingId === dep.id ? 'border-indigo-300 bg-indigo-50' : 'border-slate-200 bg-slate-50'}`}>
              {editingId === dep.id ? (
                /* ── Inline edit form ── */
                <div className="p-3 space-y-2.5">
                  <p className="text-xs font-semibold text-indigo-700 mb-1">Edit Rule</p>

                  <FieldRow label="Trigger">
                    <SearchableSelect
                      value={editForm.source_column}
                      onChange={v => setE('source_column', v)}
                      mono
                      options={allColumns.map(c => ({ value: c.column_code, label: c.column_code }))}
                    />
                  </FieldRow>

                  <FieldRow label="Action">
                    <select className="input text-sm" value={editForm.action} onChange={e => setE('action', e.target.value)}>
                      {DEP_ACTIONS.map(a => <option key={a.value} value={a.value}>{a.label}</option>)}
                    </select>
                  </FieldRow>

                  <FieldRow label="Target Field">
                    <SearchableSelect
                      value={editForm.target_column}
                      onChange={v => setE('target_column', v)}
                      placeholder="— Select field —"
                      mono
                      options={otherColumns.map(c => ({ value: c.column_code, label: c.column_code }))}
                    />
                  </FieldRow>

                  {editForm.action === 'AUTOFILL' && (
                    <FieldRow label="Source Field">
                      <input className="input text-sm font-mono" value={editForm.source_field}
                        onChange={e => setE('source_field', e.target.value)}
                        placeholder="e.g. financial_year_id" />
                    </FieldRow>
                  )}

                  <div className="flex gap-2 pt-1">
                    <button onClick={cancelEdit}
                      className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-slate-200 text-slate-500 hover:border-red-300 hover:text-red-600 transition-colors flex items-center justify-center gap-1">
                      <X className="h-3 w-3" /> Cancel
                    </button>
                    <button
                      onClick={() => updateMutation.mutate({ id: dep.id, data: editForm })}
                      disabled={updateMutation.isPending || !editForm.target_column}
                      className="flex-1 btn-primary flex items-center justify-center gap-1 text-xs disabled:opacity-50">
                      {updateMutation.isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
                      Save
                    </button>
                  </div>
                </div>
              ) : (
                /* ── Read-only row ── */
                <div className="flex items-start justify-between gap-2 p-2.5">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-700">{ACTION_LABELS[dep.action] || dep.action}</p>
                    <p className="text-xs text-slate-500">
                      <span className="font-mono">{dep.source_column}</span>
                      <span className="mx-1 text-slate-300">→</span>
                      <span className="font-mono">{dep.target_column}</span>
                      {dep.source_field && <span className="text-slate-400"> (from: {dep.source_field})</span>}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    <button onClick={() => startEdit(dep)}
                      className="p-1 text-slate-300 hover:text-indigo-500 hover:bg-indigo-50 rounded transition-colors"
                      title="Edit rule">
                      <Edit2 className="h-3.5 w-3.5" />
                    </button>
                    <button onClick={() => delMutation.mutate(dep.id)}
                      className="p-1 text-slate-300 hover:text-red-500 hover:bg-red-50 rounded transition-colors"
                      title="Delete rule">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {myDeps.length === 0 && (
        <p className="text-xs text-slate-400 text-center py-2">No dependency rules for this field</p>
      )}

      {/* Add rule */}
      <div className="border-t border-slate-100 pt-4 space-y-3">
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Add Dependency Rule</p>

        <FieldRow label="When this field changes (trigger)">
          <SearchableSelect
            value={form.source_column}
            onChange={v => set('source_column', v)}
            mono
            options={allColumns.map(c => ({ value: c.column_code, label: c.column_code }))}
          />
        </FieldRow>

        <FieldRow label="Action">
          <select className="input text-sm" value={form.action} onChange={e => set('action', e.target.value)}>
            {DEP_ACTIONS.map(a => <option key={a.value} value={a.value}>{a.label}</option>)}
          </select>
        </FieldRow>

        <FieldRow label="Target Field (affected)">
          <SearchableSelect
            value={form.target_column}
            onChange={v => set('target_column', v)}
            placeholder="— Select field —"
            mono
            options={otherColumns.map(c => ({ value: c.column_code, label: c.column_code }))}
          />
        </FieldRow>

        {form.action === 'AUTOFILL' && (
          <FieldRow label="Source Field (sub-field to copy)">
            <input className="input text-sm font-mono" value={form.source_field}
              onChange={e => set('source_field', e.target.value)}
              placeholder="e.g. financial_year_id" />
            <p className="text-xs text-slate-400 mt-0.5">
              Field from the selected parent record to copy into target
            </p>
          </FieldRow>
        )}

        <button
          onClick={() => addMutation.mutate(form)}
          disabled={addMutation.isPending || !form.target_column}
          className="btn-primary w-full flex items-center justify-center gap-2 text-sm disabled:opacity-50">
          {addMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
          Add Dependency
        </button>
      </div>

      {/* Info box */}
      <div className="bg-blue-50 border border-blue-100 rounded-lg p-3 text-xs text-blue-700">
        <p className="font-semibold mb-1">How dependencies work</p>
        <ul className="space-y-1 list-disc list-inside text-blue-600">
          <li><strong>Auto-fill</strong> — copies a field from the selected parent record</li>
          <li><strong>Lock</strong> — makes the target read-only when the trigger has a value</li>
          <li><strong>Hide</strong> — hides the target when the trigger has a value (e.g. non-empty text)</li>
          <li><strong>Show</strong> — hides the target by default; reveals it only when the trigger is set/checked (ideal for BOOLEAN checkboxes)</li>
          <li><strong>Cascade Filter</strong> — narrows the target dropdown based on the trigger value</li>
        </ul>
      </div>
    </div>
  )
}

// ─── Tab 5: Code Snippet ─────────────────────────────────────────────────────

// ─── Tab: Masking (input format + privacy display) ──────────────────────────
function MaskingTab({ col, onSave, isSaving }: any) {
  const [maskType, setMaskType]   = useState(col.mask_type || 'NONE')
  const [maskPattern, setPattern] = useState(col.mask_pattern || '')
  const [dmMode, setDmMode]       = useState(col.data_mask_mode || 'NONE')
  const [dmVisible, setDmVisible] = useState(col.data_mask_visible ?? 4)
  const [dmChar, setDmChar]       = useState(col.data_mask_char || '•')

  useEffect(() => {
    setMaskType(col.mask_type || 'NONE'); setPattern(col.mask_pattern || '')
    setDmMode(col.data_mask_mode || 'NONE'); setDmVisible(col.data_mask_visible ?? 4)
    setDmChar(col.data_mask_char || '•')
  }, [col.id])

  const dirty =
    maskType !== (col.mask_type || 'NONE') ||
    maskPattern !== (col.mask_pattern || '') ||
    dmMode !== (col.data_mask_mode || 'NONE') ||
    (dmVisible ?? 4) !== (col.data_mask_visible ?? 4) ||
    (dmChar || '•') !== (col.data_mask_char || '•')

  // Live previews
  const inSample  = maskType === 'CUSTOM' ? 'ABCDE1234F567' : (MASK_PRESETS[maskType]?.hint || 'ABCDE1234F')
  const inPreview = applyInputMask(inSample, maskType, maskPattern).display || '—'
  const dmPreview = applyDisplayMask('ABCDE1234F', dmMode, dmVisible, dmChar)

  const save = async () => {
    await onSave({
      mask_type:         maskType === 'NONE' ? null : maskType,
      mask_pattern:      maskType === 'CUSTOM' ? (maskPattern.trim() || null) : null,
      data_mask_mode:    dmMode === 'NONE' ? null : dmMode,
      data_mask_visible: (dmMode === 'NONE' || dmMode === 'FULL') ? null : Number(dmVisible),
      data_mask_char:    dmMode === 'NONE' ? null : (dmChar || '•'),
    })
    toast.success('Masking saved')
  }

  const Lbl = ({ children }: any) => (
    <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">{children}</label>
  )

  return (
    <div className="space-y-5">
      {/* ── Input mask ── */}
      <div className="rounded-lg border border-slate-200 p-3 space-y-3">
        <p className="text-xs font-semibold text-slate-700 flex items-center gap-1.5"><Wand2 className="h-3.5 w-3.5 text-indigo-500" /> Input mask <span className="font-normal text-slate-400">— formats entry; raw value is stored</span></p>
        <div>
          <Lbl>Format</Lbl>
          <SearchableSelect value={maskType} onChange={setMaskType} options={MASK_TYPE_OPTIONS} placeholder="No input mask" />
        </div>
        {maskType === 'CUSTOM' && (
          <div>
            <Lbl>Custom pattern</Lbl>
            <input className="input font-mono" value={maskPattern} onChange={e => setPattern(e.target.value)} placeholder="e.g. 99-AAAA-9999" />
            <p className="text-[11px] text-slate-400 mt-1"><code>9</code> = digit, <code>A</code> = letter, <code>*</code> = letter/digit; any other character is a literal separator.</p>
          </div>
        )}
        {maskType !== 'NONE' && (
          <div className="text-xs text-slate-500">Preview: <span className="font-mono font-semibold text-slate-800">{inPreview}</span></div>
        )}
      </div>

      {/* ── Privacy mask ── */}
      <div className="rounded-lg border border-slate-200 p-3 space-y-3">
        <p className="text-xs font-semibold text-slate-700 flex items-center gap-1.5"><EyeOff className="h-3.5 w-3.5 text-amber-500" /> Privacy mask <span className="font-normal text-slate-400">— hides value on list &amp; detail</span></p>
        <div>
          <Lbl>Mode</Lbl>
          <SearchableSelect value={dmMode} onChange={setDmMode} options={DATA_MASK_MODES} placeholder="Not masked" />
        </div>
        {dmMode !== 'NONE' && dmMode !== 'FULL' && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Lbl>Visible characters</Lbl>
              <input type="number" min={1} max={20} className="input" value={dmVisible} onChange={e => setDmVisible(Number(e.target.value))} />
            </div>
            <div>
              <Lbl>Mask character</Lbl>
              <input maxLength={1} className="input text-center" value={dmChar} onChange={e => setDmChar(e.target.value || '•')} />
            </div>
          </div>
        )}
        {dmMode !== 'NONE' && (
          <div className="text-xs text-slate-500">Preview: <span className="font-mono font-semibold text-slate-800">{dmPreview}</span></div>
        )}
      </div>

      <button onClick={save} disabled={!dirty || isSaving}
        className="w-full btn-primary flex items-center justify-center gap-2 text-sm disabled:opacity-40">
        {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
        Save Masking
      </button>
    </div>
  )
}


function CodeTab({ col, onSave, isSaving, isLinesColumn = false }) {
  const [snippet, setSnippet] = useState(col.code_snippet || '')
  const dirty = snippet !== (col.code_snippet || '')

  useEffect(() => { setSnippet(col.code_snippet || '') }, [col.id])

  return (
    <div className="space-y-3">
      {/* Info banner */}
      <div className="bg-indigo-50 border border-indigo-100 rounded-lg p-3 text-xs text-indigo-700 space-y-1">
        <p className="font-semibold flex items-center gap-1.5">
          <Code2 className="h-3.5 w-3.5" /> JavaScript snippet for this field
        </p>
        <p className="text-indigo-600 leading-relaxed">
          Use <code className="bg-indigo-100 px-1 rounded font-mono">row.field_name</code> to read other fields,
          and <code className="bg-indigo-100 px-1 rounded font-mono">return</code> a value to compute this field automatically.
        </p>
        {isLinesColumn && (
          <p className="text-indigo-600 leading-relaxed">
            On a line item, <code className="bg-indigo-100 px-1 rounded font-mono">row.field_name</code> reads the current line's own fields,
            and <code className="bg-indigo-100 px-1 rounded font-mono">header.field_name</code> reads the parent header field (undefined outside line items).
          </p>
        )}
      </div>

      {/* Code editor */}
      <div className="rounded-lg overflow-hidden border border-slate-700">
        {/* Editor title bar */}
        <div className="flex items-center justify-between px-3 py-1.5 bg-[#1e1e2e] border-b border-slate-700">
          <span className="text-[11px] font-mono text-slate-400">{col.column_code}.js</span>
          {col.code_snippet && !dirty && (
            <span className="text-[10px] bg-green-900 text-green-300 px-1.5 py-0.5 rounded">saved</span>
          )}
          {dirty && (
            <span className="text-[10px] bg-amber-900 text-amber-300 px-1.5 py-0.5 rounded">unsaved</span>
          )}
        </div>
        <textarea
          className="w-full bg-[#12121f] text-green-300 font-mono text-xs px-3 py-3 focus:outline-none focus:ring-1 focus:ring-indigo-500 resize-none placeholder-slate-600 block"
          rows={12}
          spellCheck={false}
          value={snippet}
          onChange={e => setSnippet(e.target.value)}
          placeholder={isLinesColumn
            ? `// Computed field example:\n// return row.quantity * row.unit_price;\n\n// Header → Line example:\n// return (header?.purchase_rate || 0) * (row?.quantity || 0);\n\n// Conditional:\n// return row.amount > 100000 ? 'High' : 'Normal';`
            : `// Computed field example:\n// return row.quantity * row.unit_price;\n\n// Conditional:\n// return row.amount > 100000 ? 'High' : 'Normal';`}
        />
      </div>

      {/* Quick examples */}
      <div className="space-y-1.5">
        <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide">Quick insert</p>
        {[
          { label: 'Multiply two fields',  code: 'return row.quantity * row.unit_price;' },
          { label: 'Sum of fields',        code: 'return row.basic + row.allowance + row.bonus;' },
          { label: 'Conditional value',    code: "return row.amount > 100000 ? 'High' : 'Normal';" },
          ...(isLinesColumn ? [{ label: 'Header field × Line field', code: 'return (header?.purchase_rate || 0) * (row?.quantity || 0);' }] : []),
        ].map(ex => (
          <button
            key={ex.label}
            type="button"
            onClick={() => setSnippet(ex.code)}
            className="w-full text-left px-2.5 py-1.5 rounded bg-slate-50 hover:bg-indigo-50 border border-slate-200 hover:border-indigo-300 transition-colors"
          >
            <p className="text-xs font-medium text-slate-700">{ex.label}</p>
            <p className="text-[10px] font-mono text-slate-400 truncate">{ex.code}</p>
          </button>
        ))}
      </div>

      {/* Clear + Save */}
      <div className="flex gap-2 pt-1">
        {snippet && (
          <button
            type="button"
            onClick={() => setSnippet('')}
            className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 text-slate-500 hover:border-red-300 hover:text-red-600 transition-colors"
          >
            Clear
          </button>
        )}
        <button
          onClick={async () => { await onSave({ code_snippet: snippet || null }); toast.success('Code snippet saved') }}
          disabled={!dirty || isSaving}
          className="flex-1 btn-primary flex items-center justify-center gap-2 text-sm disabled:opacity-40"
        >
          {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Save Snippet
        </button>
      </div>
    </div>
  )
}


// ─── Main FieldConfigPanel ────────────────────────────────────────────────────

export default function FieldConfigPanel({ col, tableCode, allColumns, onSave, isSaving, existingSections, formType, pendingSteps, pendingSubSections, isLinesColumn = false }) {
  const [activeTab, setActiveTab] = useState('display')

  const [displayForm, setDisplayForm] = useState({
    column_label:   col.column_label,
    help_text:      col.help_text    || '',
    placeholder:    col.placeholder  || '',
    col_span:       col.col_span     || 2,
    is_required:    col.is_required,
    show_in_form:   col.show_in_form,
    show_in_list:   col.show_in_list,
    is_list_filter: col.is_list_filter || false,
    filter_operator: col.filter_operator || 'EQ',
    filter_option_source: col.filter_option_source || '',
    filter_option_sql:    col.filter_option_sql    || '',
    filter_seeds:         col.filter_seeds         || false,
    filter_seed_lock:     col.filter_seed_lock     || false,
    is_readonly:    col.is_readonly   || false,
    char_case:      col.char_case     || 'any',
    section_name:   col.section_name || 'Details',
    is_encrypted:   col.is_encrypted || false,
    exclude_from_save: col.exclude_from_save || false,
    field_icon:     col.field_icon    || null,
    default_value:  col.default_value || '',
    is_multi_select: col.is_multi_select || false,
    lookup_limit:   col.lookup_limit  || null,
    ui_widget:      col.ui_widget     || null,
    pad_length:     col.pad_length    || 0,
    hide_empty_option: !!col.hide_empty_option,
    list_wrap:        col.list_wrap !== false,
    bool_true_label:  col.bool_true_label  || '',
    bool_false_label: col.bool_false_label || '',
  })

  useEffect(() => {
    setDisplayForm({
      column_label:   col.column_label,
      help_text:      col.help_text    || '',
      placeholder:    col.placeholder  || '',
      col_span:       col.col_span     || 2,
      is_required:    col.is_required,
      show_in_form:   col.show_in_form,
      show_in_list:   col.show_in_list,
      is_list_filter: col.is_list_filter || false,
      filter_operator: col.filter_operator || 'EQ',
      filter_option_source: col.filter_option_source || '',
      filter_option_sql:    col.filter_option_sql    || '',
      filter_seeds:         col.filter_seeds         || false,
      filter_seed_lock:     col.filter_seed_lock     || false,
      is_readonly:    col.is_readonly   || false,
      char_case:      col.char_case     || 'any',
      section_name:   col.section_name || 'Details',
      is_encrypted:   col.is_encrypted || false,
      exclude_from_save: col.exclude_from_save || false,
      field_icon:     col.field_icon    || null,
      default_value:  col.default_value || '',
      is_multi_select: col.is_multi_select || false,
      lookup_limit:   col.lookup_limit  || null,
      ui_widget:      col.ui_widget     || null,
      pad_length:     col.pad_length    || 0,
      hide_empty_option: !!col.hide_empty_option,
      list_wrap:        col.list_wrap !== false,
      bool_true_label:  col.bool_true_label  || '',
      bool_false_label: col.bool_false_label || '',
    })
  }, [col.id])

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* Field identity header */}
      <div className="px-4 py-3 border-b border-slate-200 bg-slate-50">
        <div className="flex items-center gap-2 mb-0.5">
          <Settings2 className="h-4 w-4 text-indigo-500" />
          <p className="text-sm font-semibold text-slate-800">{col.column_label}</p>
        </div>
        <p className="font-mono text-xs text-slate-400">{col.column_code} · {col.data_type}</p>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-200 bg-white flex-shrink-0">
        {TABS.map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex-1 flex flex-col items-center gap-0.5 py-2 text-xs font-medium transition-colors border-b-2 ${
              activeTab === tab.id
                ? 'border-indigo-600 text-indigo-600'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            <tab.icon className="h-3.5 w-3.5" />
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div className="flex-1 overflow-y-auto px-4 py-4">
        {activeTab === 'display' && (
          <DisplayTab form={displayForm} set={(k, v) => setDisplayForm(f => ({ ...f, [k]: v }))}
            col={col} onSave={onSave} isSaving={isSaving}
            existingSections={existingSections}
            formType={formType} allColumns={allColumns} pendingSteps={pendingSteps} pendingSubSections={pendingSubSections}
            isLinesColumn={isLinesColumn} />
        )}
        {activeTab === 'source' && (
          <SourceTab col={col} tableCode={tableCode} onSave={onSave} isSaving={isSaving} allColumns={allColumns} />
        )}
        {activeTab === 'validation' && (
          <ValidationTab col={col} tableCode={tableCode} />
        )}
        {activeTab === 'masking' && (
          <MaskingTab col={col} onSave={onSave} isSaving={isSaving} />
        )}
        {activeTab === 'deps' && (
          <DependenciesTab col={col} tableCode={tableCode} allColumns={allColumns} />
        )}
        {activeTab === 'code' && (
          <CodeTab col={col} onSave={onSave} isSaving={isSaving} isLinesColumn={isLinesColumn} />
        )}
      </div>
    </div>
  )
}
