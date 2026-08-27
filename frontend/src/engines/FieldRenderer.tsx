import React from 'react'
import SearchableDropdown from './SearchableDropdown'
import MultiSelectDropdown from './MultiSelectDropdown'
import LovGridDropdown from './LovGridDropdown'
import client from '../core/api/client'
import { useAuth } from '../core/auth/AuthContext'
import { useI18n } from '../core/i18n'
import { maskPatternFor, formatByPattern, stripToRaw, applyDisplayMask } from './masking'

/**
 * FieldRenderer — renders any form field based on its config object.
 *
 * config shape:
 *   code            string   — column_code
 *   label           string   — column_label
 *   dataType        string   — VARCHAR|TEXT|INTEGER|NUMERIC|DATE|BOOLEAN|TIMESTAMP
 *   refType         string?  — MASTER|FORM|STATIC|null
 *   refTarget       string?  — table name (MASTER) or table_code (FORM)
 *   refFilter       string?  — status filter for FORM lookups (e.g. "APPROVED")
 *   refDisplayFields string? — comma-separated fields to show
 *   staticOptions   array?   — [{value, label}] for STATIC
 *   required        bool
 *   helpText        string?
 *
 * Extra props for auto-fill:
 *   onFormRefSelected(recordData) — called when a FORM ref is selected with the full record
 *
 * Cascade filter props:
 *   cascadeRules    array?   — [{source_column, target_column, action}] from cfg_gen_dependencies
 *   fieldConfigs    object?  — {col_code: {refTarget, ...}} — all fields in this form
 */

// Derive the cascade_col param from a parent table name.
// e.g. "countries" → "country_id", "states" → "state_id"
function deriveFilterCol(refTarget) {
  if (!refTarget) return null
  const singular = refTarget.endsWith('ies')
    ? refTarget.slice(0, -3) + 'y'   // countries → country
    : refTarget.replace(/s$/, '')     // states → state, departments → department
  return `${singular}_id`
}

export interface FieldRendererProps {
  config: any
  value?: any
  onChange?: (...args: any[]) => void
  error?: any
  disabled?: boolean
  onFormRefSelected?: (...args: any[]) => void
  onLovSelect?: (...args: any[]) => void
  dateMin?: any
  dateMax?: any
  formValues?: any
  cascadeRules?: any[]
  fieldConfigs?: any
  labelPosition?: string
  icon?: any
  highlighted?: boolean
  highlightInfo?: { old?: any; new?: any }
}

export default function FieldRenderer({
  config,
  value,
  onChange = () => {},
  error,
  disabled = false,
  onFormRefSelected,
  onLovSelect,
  dateMin,
  dateMax,
  formValues,
  cascadeRules = [],
  fieldConfigs = {},
  labelPosition = 'top',
  icon = null,
  highlighted = false,
  highlightInfo = undefined,
}: FieldRendererProps) {
  const { user } = (useAuth() || {}) as any
  // Resolve label / section to the current locale up-front. Labels are stored
  // either as a plain string (legacy) or a JSON translations dict — pickLabel
  // returns the right string either way. Every downstream `config.label`
  // reference in this function now gets the resolved text automatically.
  const { pickLabel } = useI18n()
  config = { ...config, label: pickLabel(config.label), section: pickLabel(config.section) }
  const { dataType, refType, refTarget, refFilter, refDisplayFields, staticOptions, isMultiSelect, lookupLimit, uiWidget } = config
  // Widget types set directly as data_type take precedence; ui_widget is a legacy fallback
  const WIDGET_TYPES = new Set(['EMAIL','MOBILE','URL','PASSWORD','COLOR','DATETIME','TIME','RANGE','TOGGLE','RADIO','CHECKBOX'])
  const effectiveWidget = WIDGET_TYPES.has(dataType) ? dataType : (uiWidget || null)

  // Character-case helper — applies admin-configured case constraint to text input
  const charCase = config.charCase || 'any'
  const applyCase = (v) => {
    if (!v) return v
    if (charCase === 'upper') return String(v).toUpperCase()
    if (charCase === 'lower') return String(v).toLowerCase()
    return v
  }
  const caseStyle = charCase === 'upper' ? { textTransform: 'uppercase' }
                  : charCase === 'lower' ? { textTransform: 'lowercase' }
                  : {}

  // Input mask — formats the text field as you type; the RAW value is stored.
  const maskPat = maskPatternFor(config.maskType, config.maskPattern)
  const maskDisplay = (v) => (maskPat ? formatByPattern(v, maskPat) : (v ?? ''))
  // strip formatting → raw, then apply case constraint (store raw)
  const applyInput = (v) => applyCase(maskPat ? stripToRaw(v) : v)
  // Privacy mask on read-only/detail display (never while editing an enabled field)
  const privacyMode = config.dataMaskMode
  const showMasked  = disabled && privacyMode && privacyMode !== 'NONE'
  const textValue = showMasked
    ? applyDisplayMask(value, privacyMode, config.dataMaskVisible, config.dataMaskChar)
    : (maskPat ? maskDisplay(value) : (value ?? ''))

  const renderContent = () => {
    // ── MASTER reference → searchable dropdown ────────────────────────────────
    if (refType === 'MASTER' && refTarget) {
    // Compute cascade filter URL if this field is a CASCADE_FILTER target
    const cascadeRule = cascadeRules.find(
      r => r.action === 'CASCADE_FILTER' && r.target_column === config.code
    )
    const _dfParam = refDisplayFields ? `display_fields=${encodeURIComponent(refDisplayFields)}` : ''
    let masterFetchUrl = `/masters/${refTarget}/lookup${_dfParam ? '?' + _dfParam : ''}`
    let cascadeDisabled = false
    if (cascadeRule) {
      const triggerVal = formValues?.[cascadeRule.source_column]
      if (triggerVal) {
        const triggerCfg = fieldConfigs[cascadeRule.source_column]
        const filterCol  = deriveFilterCol(triggerCfg?.refTarget || triggerCfg?.ref_target)
        if (filterCol) {
          masterFetchUrl = `/masters/${refTarget}/lookup?cascade_col=${filterCol}&cascade_val=${triggerVal}${_dfParam ? '&' + _dfParam : ''}`
        }
      } else {
        // Parent not selected yet — disable child so it doesn't show unfiltered data
        cascadeDisabled = true
      }
    }

    if (isMultiSelect) {
      return (
        <FieldWrap config={config} error={error} labelPosition={labelPosition} iconEl={icon} disabled={disabled}>
          <MultiSelectDropdown
            value={value}
            onChange={onChange}
            fetchUrl={masterFetchUrl}
            placeholder={`Select ${config.label}…`}
            disabled={disabled || cascadeDisabled}
            limit={lookupLimit}
          />
        </FieldWrap>
      )
    }
    return (
      <FieldWrap config={config} error={error} labelPosition={labelPosition} iconEl={icon} disabled={disabled}>
        <SearchableDropdown
          value={value}
          onChange={onChange}
          fetchUrl={masterFetchUrl}
          placeholder={cascadeDisabled ? `Select ${fieldConfigs[cascadeRule?.source_column]?.label || 'parent'} first…` : `Select ${config.label}…`}
          disabled={disabled || cascadeDisabled}
          limit={lookupLimit}
        />
      </FieldWrap>
    )
  }

  // ── Custom API dropdown ───────────────────────────────────────────────────
  if (refType === 'API' && config.refConfig?.url) {
    const rc = config.refConfig
    const url = rc.url
    const valueKey  = rc.value_key  || 'id'
    const labelKey  = rc.label_key  || 'display'

    const normalise = (items) => (items || []).map(item => ({
      id:      item[valueKey],
      display: Array.isArray(labelKey)
        ? labelKey.map(k => item[k]).filter(Boolean).join(' — ')
        : item[labelKey] || item.display || String(item[valueKey]),
    }))

    const fetchUrl = (`${url}${url.includes('?') ? '&' : '?'}` +
      Object.entries(rc.extra_params || {}).map(([k, v]) => `${k}=${v}`).join('&'))
      .replace(/\?$/, '')

    if (isMultiSelect) {
      return (
        <FieldWrap config={config} error={error} labelPosition={labelPosition} iconEl={icon} disabled={disabled}>
          <MultiSelectDropdown
            value={value}
            onChange={onChange}
            fetchUrl={fetchUrl}
            normaliseItems={normalise}
            placeholder={`Select ${config.label}…`}
            disabled={disabled}
            limit={lookupLimit}
          />
        </FieldWrap>
      )
    }
    return (
      <FieldWrap config={config} error={error} labelPosition={labelPosition} iconEl={icon} disabled={disabled}>
        <SearchableDropdown
          value={value}
          onChange={onChange}
          fetchUrl={fetchUrl}
          placeholder={`Select ${config.label}…`}
          disabled={disabled}
          normaliseItems={normalise}
          limit={lookupLimit}
        />
      </FieldWrap>
    )
  }

  // ── INTEGRATION reference → calls /api/integrations/run/{name} ──────────────
  if (refType === 'INTEGRATION' && refTarget) {
    const valueKey  = refFilter || 'id'
    const labelKeys = config.refDisplayFields
      ? config.refDisplayFields.split(',').map(k => k.trim())
      : ['name', 'display']

    const normalise = (resp) => {
      const items = Array.isArray(resp) ? resp : (resp?.data || [])
      const hasExplicitKey = !!config.refDisplayFields
      return items.map(item => ({
        id:      item[valueKey],
        display: labelKeys.map(k => item[k]).filter(Boolean).join(' — ')
                 || (!hasExplicitKey && (item.name || item.display))
                 || String(item[valueKey] ?? ''),
      }))
    }

    const fetchUrl = `/integrations/run/${refTarget}`

    if (isMultiSelect) {
      return (
        <FieldWrap config={config} error={error} labelPosition={labelPosition} iconEl={icon} disabled={disabled}>
          <MultiSelectDropdown
            value={value}
            onChange={onChange}
            fetchUrl={fetchUrl}
            normaliseItems={normalise}
            placeholder={`Select ${config.label}…`}
            disabled={disabled}
            limit={lookupLimit}
          />
        </FieldWrap>
      )
    }
    return (
      <FieldWrap config={config} error={error} labelPosition={labelPosition} iconEl={icon} disabled={disabled}>
        <SearchableDropdown
          value={value}
          onChange={onChange}
          fetchUrl={fetchUrl}
          normaliseItems={normalise}
          placeholder={`Select ${config.label}…`}
          disabled={disabled}
          limit={lookupLimit}
        />
      </FieldWrap>
    )
  }

  // ── FORM reference → searchable dropdown + auto-fill callback ─────────────
  if (refType === 'FORM' && refTarget) {
    const kebab      = refTarget.replace(/_/g, '-')
    const statusParam= refFilter ? `status=${refFilter}` : 'status=APPROVED'

    // Dependent (cascade) filter: show only records matching parent field value(s).
    // Supports single (refConfig.cascade_from/cascade_col) or multi (refConfig.cascade: [{from,col}]).
    const _casList = Array.isArray(config.refConfig?.cascade) ? config.refConfig.cascade : null
    let _casParam = '', _casWait = false
    if (_casList) {
      const _pairs: any[] = []
      for (const _c of _casList) {
        const _v = formValues?.[_c.from]
        if (_v === undefined || _v === null || _v === '') { _casWait = true; break }
        _pairs.push({ col: _c.col, val: _v })
      }
      if (!_casWait && _pairs.length) _casParam = `&cascade=${encodeURIComponent(JSON.stringify(_pairs))}`
    } else if (config.refConfig?.cascade_from) {
      const _cf = config.refConfig.cascade_from
      const _cc = config.refConfig.cascade_col
      const _cv = formValues?.[_cf]
      if (_cv === undefined || _cv === null || _cv === '') _casWait = true
      else if (_cc) _casParam = `&cascade_col=${encodeURIComponent(_cc)}&cascade_val=${encodeURIComponent(_cv)}`
    }
    const _casFrom = config.refConfig?.cascade_from || (_casList && _casList[0] && _casList[0].from)
    const _formFetchUrl = `/forms/${kebab}/lookup?${statusParam}${_casParam}`

    const valueKey = config.refConfig?.value_key || 'id'
    const labelKey = config.refConfig?.label_key || 'record_number'

    const normalise = (items) => (items || []).map(item => {
      const display = labelKey.split(',')
        .map(k => k.trim())
        .map(k => item[k])
        .filter(v => v !== null && v !== undefined && v !== '')
        .join(' — ')
      return {
        id:      item[valueKey] ?? item.id,
        display: display || item.display || item.record_number || `#${item.id}`,
      }
    })

    if (isMultiSelect) {
      return (
        <FieldWrap config={config} error={error} labelPosition={labelPosition} iconEl={icon} disabled={disabled}>
          <MultiSelectDropdown
            value={value}
            onChange={onChange}
            fetchUrl={_formFetchUrl}
            normaliseItems={normalise}
            placeholder={_casWait ? `Select ${fieldConfigs?.[_casFrom]?.label || 'parent'} first…` : `Select ${config.label}…`}
            disabled={disabled || _casWait}
            limit={lookupLimit}
          />
        </FieldWrap>
      )
    }

    const handleSelect = async (id) => {
      onChange(id)
      if (onFormRefSelected && id) {
        try {
          const res = await client.get(`/forms/${kebab}/records/${id}`)
          onFormRefSelected(config.code, res.data)
        } catch { /* silent */ }
      }
    }

    return (
      <FieldWrap config={config} error={error} labelPosition={labelPosition} iconEl={icon} disabled={disabled}>
        <SearchableDropdown
          value={value}
          onChange={handleSelect}
          fetchUrl={_formFetchUrl}
          placeholder={_casWait ? `Select ${fieldConfigs?.[_casFrom]?.label || 'parent'} first…` : `Select ${config.label}…`}
          disabled={disabled || _casWait}
          normaliseItems={normalise}
          limit={lookupLimit}
        />
      </FieldWrap>
    )
  }

  // ── LOOKUP (named SQL query with param mappings) ──────────────────────────
  if (refType === 'LOOKUP' && config.refConfig?.lookup_code) {
    const { lookup_code, param_mappings = [] } = config.refConfig
    const qParams = new URLSearchParams()
    param_mappings.forEach(({ param, source, source_value }) => {
      let val: any = null
      if (source === 'form_field')   val = formValues?.[source_value]
      if (source === 'current_user') val = user?.[source_value]
      if (source === 'fixed')        val = source_value
      if (source === 'today')        val = new Date().toISOString().split('T')[0]
      if (val !== null && val !== undefined && val !== '') qParams.set(param, String(val))
    })
    const paramStr = qParams.toString()
    const fetchUrl = `/lookups/${lookup_code}${paramStr ? '?' + paramStr : ''}`
    const hasLov = Object.keys(config.lovMapping || {}).length > 0
    const displayFields = config.refConfig?.lov_display_fields || []
    const lovPanel = config.refConfig?.lov_panel || {}

    // Grid panel mode — when admin configured display columns
    if (displayFields.length > 0) {
      return (
        <FieldWrap config={config} error={error} labelPosition={labelPosition} iconEl={icon} disabled={disabled}>
          <LovGridDropdown
            value={value}
            onChange={onChange}
            fetchUrl={fetchUrl}
            displayFields={displayFields}
            placeholder={`Select ${config.label}…`}
            disabled={disabled}
            onSelectFull={hasLov ? (item) => onLovSelect?.(config.code, item) : undefined}
            limit={lookupLimit}
            panelPosition={lovPanel.position}
            panelWidth={lovPanel.width}
            panelMaxHeight={lovPanel.maxHeight}
          />
        </FieldWrap>
      )
    }

    if (isMultiSelect) {
      return (
        <FieldWrap config={config} error={error} labelPosition={labelPosition} iconEl={icon} disabled={disabled}>
          <MultiSelectDropdown
            value={value}
            onChange={onChange}
            fetchUrl={fetchUrl}
            placeholder={`Select ${config.label}…`}
            disabled={disabled}
            limit={lookupLimit}
          />
        </FieldWrap>
      )
    }
    return (
      <FieldWrap config={config} error={error} labelPosition={labelPosition} iconEl={icon} disabled={disabled}>
        <SearchableDropdown
          value={value}
          onChange={onChange}
          fetchUrl={fetchUrl}
          resolveUrl={`/lookups/${lookup_code}/resolve`}
          placeholder={`Select ${config.label}…`}
          disabled={disabled}
          onSelectFull={hasLov ? (item) => onLovSelect?.(config.code, item) : undefined}
          limit={lookupLimit}
        />
      </FieldWrap>
    )
  }

  // ── CODE_MASTER reference → searchable dropdown via /code-master/by-group ─
  if (refType === 'CODE_MASTER' && refTarget) {
    const normalise = (items) => (items || []).map(item => ({
      id:      item.code_mst_id,
      display: item.display_code
        ? `${item.code_desc} (${item.display_code})`
        : item.code_desc,
    }))

    if (isMultiSelect) {
      return (
        <FieldWrap config={config} error={error} labelPosition={labelPosition} iconEl={icon} disabled={disabled}>
          <MultiSelectDropdown
            value={value}
            onChange={onChange}
            fetchUrl={`/code-master/by-group/${refTarget}`}
            normaliseItems={normalise}
            placeholder={`Select ${config.label}…`}
            disabled={disabled}
            limit={lookupLimit}
          />
        </FieldWrap>
      )
    }
    return (
      <FieldWrap config={config} error={error} labelPosition={labelPosition} iconEl={icon} disabled={disabled}>
        <SearchableDropdown
          value={value}
          onChange={onChange}
          fetchUrl={`/code-master/by-group/${refTarget}`}
          normaliseItems={normalise}
          placeholder={`Select ${config.label}…`}
          disabled={disabled}
          limit={lookupLimit}
        />
      </FieldWrap>
    )
  }

  // ── RADIO widget — STATIC options rendered as radio buttons ──────────────
  if (effectiveWidget ==='RADIO' && Array.isArray(staticOptions) && staticOptions.length > 0) {
    return (
      <FieldWrap config={config} error={error} labelPosition={labelPosition} iconEl={icon} disabled={disabled}>
        <div className="flex flex-wrap gap-4 pt-1">
          {staticOptions.map(opt => (
            <label key={opt.value} className="flex items-center gap-1.5 text-sm cursor-pointer">
              <input
                type="radio"
                name={config.code}
                value={opt.value}
                checked={String(value) === String(opt.value)}
                onChange={() => onChange(opt.value)}
                disabled={disabled}
                className="h-4 w-4 text-indigo-600 border-slate-300 focus:ring-indigo-500"
              />
              <span className={disabled ? 'text-slate-400' : 'text-slate-700'}>{opt.label}</span>
            </label>
          ))}
        </div>
      </FieldWrap>
    )
  }

  // ── STATIC dropdown ───────────────────────────────────────────────────────
  // Render a select whenever static options are configured, even if refType
  // was left blank (a field with a fixed option list is implicitly STATIC).
  if ((refType === 'STATIC' || !refType) && Array.isArray(staticOptions) && staticOptions.length > 0) {
    if (isMultiSelect) {
      return (
        <FieldWrap config={config} error={error} labelPosition={labelPosition} iconEl={icon} disabled={disabled}>
          <MultiSelectDropdown
            value={value}
            onChange={onChange}
            staticOptions={staticOptions}
            placeholder={`Select ${config.label}…`}
            disabled={disabled}
          />
        </FieldWrap>
      )
    }
    return (
      <FieldWrap config={config} error={error} labelPosition={labelPosition} iconEl={icon} disabled={disabled}>
        <select
          value={value ?? ''}
          onChange={e => onChange(e.target.value || null)}
          disabled={disabled}
          className="input"
        >
          {!config.hideEmptyOption && <option value="">— Select {config.label} —</option>}
          {staticOptions.map(opt => (
            <option key={opt.value} value={opt.value}>{opt.label}</option>
          ))}
        </select>
      </FieldWrap>
    )
  }

  // ── Widget-specific renders (ui_widget overrides default type render) ─────
  if (effectiveWidget ==='EMAIL') {
    return (
      <FieldWrap config={config} error={error} labelPosition={labelPosition} iconEl={icon} disabled={disabled}>
        <input type="email" value={value ?? ''} onChange={e => onChange(e.target.value)}
          disabled={disabled} className="input" placeholder={config.placeholder || 'name@example.com'} />
      </FieldWrap>
    )
  }
  if (effectiveWidget ==='MOBILE') {
    return (
      <FieldWrap config={config} error={error} labelPosition={labelPosition} iconEl={icon} disabled={disabled}>
        <input type="tel" value={value ?? ''} onChange={e => onChange(e.target.value)}
          disabled={disabled} className="input" placeholder={config.placeholder || '+91 00000 00000'} />
      </FieldWrap>
    )
  }
  if (effectiveWidget ==='URL') {
    return (
      <FieldWrap config={config} error={error} labelPosition={labelPosition} iconEl={icon} disabled={disabled}>
        <input type="url" value={value ?? ''} onChange={e => onChange(e.target.value)}
          disabled={disabled} className="input" placeholder={config.placeholder || 'https://'} />
      </FieldWrap>
    )
  }
  if (effectiveWidget ==='PASSWORD') {
    return (
      <FieldWrap config={config} error={error} labelPosition={labelPosition} iconEl={icon} disabled={disabled}>
        <input type="password" value={value ?? ''} onChange={e => onChange(e.target.value)}
          disabled={disabled} className="input" placeholder={config.placeholder || '••••••••'} autoComplete="new-password" />
      </FieldWrap>
    )
  }
  if (effectiveWidget ==='COLOR') {
    return (
      <FieldWrap config={config} error={error} labelPosition={labelPosition} iconEl={icon} disabled={disabled}>
        <div className="flex items-center gap-2">
          <input type="color" value={value || '#6366f1'} onChange={e => onChange(e.target.value)}
            disabled={disabled} className="h-9 w-14 rounded border border-slate-300 cursor-pointer p-0.5 bg-white" />
          <input type="text" value={value ?? ''} onChange={e => onChange(e.target.value)}
            disabled={disabled} className="input flex-1 font-mono text-sm" placeholder="#6366f1" />
        </div>
      </FieldWrap>
    )
  }
  if (effectiveWidget ==='DATETIME') {
    return (
      <FieldWrap config={config} error={error} labelPosition={labelPosition} iconEl={icon} disabled={disabled}>
        <input type="datetime-local" value={value ?? ''} onChange={e => onChange(e.target.value)}
          disabled={disabled} className="input" />
      </FieldWrap>
    )
  }
  if (effectiveWidget ==='TIME') {
    return (
      <FieldWrap config={config} error={error} labelPosition={labelPosition} iconEl={icon} disabled={disabled}>
        <input type="time" value={value ?? ''} onChange={e => onChange(e.target.value)}
          disabled={disabled} className="input" />
      </FieldWrap>
    )
  }
  if (effectiveWidget ==='RANGE') {
    const rMin = config.uiWidgetConfig?.min ?? 0
    const rMax = config.uiWidgetConfig?.max ?? 100
    const rStep = config.uiWidgetConfig?.step ?? 1
    return (
      <FieldWrap config={config} error={error} labelPosition={labelPosition} iconEl={icon} disabled={disabled}>
        <div className="flex items-center gap-3">
          <input type="range" min={rMin} max={rMax} step={rStep} value={value ?? rMin}
            onChange={e => onChange(parseFloat(e.target.value))}
            disabled={disabled} className="flex-1 h-2 accent-indigo-600" />
          <span className="text-sm font-mono w-12 text-right text-slate-700 tabular-nums">{value ?? rMin}</span>
        </div>
      </FieldWrap>
    )
  }
  if (effectiveWidget ==='TOGGLE') {
    return (
      <FieldWrap config={config} error={error} inline labelPosition={labelPosition} iconEl={icon} disabled={disabled}>
        <button
          type="button"
          onClick={() => !disabled && onChange(!value)}
          className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors focus:outline-none ${
            value ? 'bg-indigo-600' : 'bg-slate-300'
          } ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
        >
          <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
            value ? 'translate-x-[18px]' : 'translate-x-0.5'
          }`} />
        </button>
      </FieldWrap>
    )
  }

  if (effectiveWidget === 'CHECKBOX') {
    return (
      <FieldWrap config={config} error={error} inline labelPosition={labelPosition} iconEl={icon} disabled={disabled}>
        <div
          role="checkbox"
          aria-checked={!!value}
          tabIndex={disabled ? -1 : 0}
          onClick={() => !disabled && onChange(!value)}
          onKeyDown={e => (e.key === ' ' || e.key === 'Enter') && !disabled && onChange(!value)}
          className={`flex h-5 w-5 items-center justify-center rounded border-2 transition-all cursor-pointer ${
            value ? 'bg-indigo-600 border-indigo-600' : 'bg-white border-slate-300 hover:border-indigo-400'
          } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
        >
          {!!value && (
            <svg className="h-3 w-3 text-white" viewBox="0 0 12 12" fill="none">
              <path d="M2 6l3 3 5-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          )}
        </div>
      </FieldWrap>
    )
  }

  // ── TEXT / large string ───────────────────────────────────────────────────
  if (dataType === 'TEXT') {
    return (
      <FieldWrap config={config} error={error} labelPosition={labelPosition} iconEl={icon} disabled={disabled}>
        <textarea
          value={value ?? ''}
          onChange={e => onChange(applyCase(e.target.value))}
          disabled={disabled}
          rows={3}
          className="input resize-none"
          placeholder={config.label}
          style={caseStyle}
        />
      </FieldWrap>
    )
  }

  // ── BOOLEAN ───────────────────────────────────────────────────────────────
  if (dataType === 'BOOLEAN') {
    // Admin can pick the input style via ui_widget on the column:
    //   SELECT / DROPDOWN  → labelled dropdown (uses bool_true_label / bool_false_label)
    //   TOGGLE             → handled earlier as effectiveWidget = 'TOGGLE'
    //   (default)          → checkbox
    const _boolWidget = (uiWidget || '').toUpperCase()
    const _tLabel = config.boolTrueLabel  || 'Yes'
    const _fLabel = config.boolFalseLabel || 'No'
    if (_boolWidget === 'SELECT' || _boolWidget === 'DROPDOWN') {
      // Coerce a range of truthy/falsy shapes to real booleans:
      //   true | "true" | 1 | "1"  → true
      //   false | "false" | 0 | "0" → false
      // This matters because cfg.default_value is stored as a string ("true"),
      // and edit-mode payloads occasionally return "t"/"f" from Postgres too.
      const _vb =
        value === true  || value === 'true'  || value === 't' || value === '1' || value === 1 ? true  :
        value === false || value === 'false' || value === 'f' || value === '0' || value === 0 ? false : null
      const _sv = _vb === true ? '1' : _vb === false ? '0' : ''
      const _hideEmpty = !!config.hideEmptyOption
      return (
        <FieldWrap config={config} error={error} labelPosition={labelPosition} iconEl={icon} disabled={disabled}>
          <select
            className="input"
            value={_sv}
            disabled={disabled}
            onChange={e => {
              const v = e.target.value
              onChange(v === '' ? null : v === '1')
            }}
          >
            {!_hideEmpty && <option value="">— Select —</option>}
            <option value="1">{_tLabel}</option>
            <option value="0">{_fLabel}</option>
          </select>
        </FieldWrap>
      )
    }
    return (
      <FieldWrap config={config} error={error} inline labelPosition={labelPosition} iconEl={icon} disabled={disabled}>
        <input
          type="checkbox"
          checked={!!value}
          onChange={e => onChange(e.target.checked)}
          disabled={disabled}
          className="h-4 w-4 text-indigo-600 rounded border-slate-300 focus:ring-indigo-500"
        />
      </FieldWrap>
    )
  }

  // ── DATE ──────────────────────────────────────────────────────────────────
  if (dataType === 'DATE') {
    return (
      <FieldWrap config={config} error={error} labelPosition={labelPosition} iconEl={icon} disabled={disabled}>
        <input
          type="date"
          value={value ?? ''}
          onChange={e => onChange(e.target.value)}
          disabled={disabled}
          className="input"
          min={dateMin}
          max={dateMax}
        />
      </FieldWrap>
    )
  }

  // ── NUMERIC ───────────────────────────────────────────────────────────────
  if (dataType === 'NUMERIC') {
    return (
      <FieldWrap config={config} error={error} labelPosition={labelPosition} iconEl={icon} disabled={disabled}>
        <input
          type="number"
          step="0.01"
          value={value ?? ''}
          onChange={e => onChange(e.target.value === '' ? null : parseFloat(e.target.value))}
          disabled={disabled}
          className="input"
          placeholder="0.00"
        />
      </FieldWrap>
    )
  }

  // ── INTEGER (non-reference) ───────────────────────────────────────────────
  if (dataType === 'INTEGER') {
    return (
      <FieldWrap config={config} error={error} labelPosition={labelPosition} iconEl={icon} disabled={disabled}>
        <input
          type="number"
          step="1"
          value={value ?? ''}
          onChange={e => onChange(e.target.value === '' ? null : parseInt(e.target.value, 10))}
          disabled={disabled}
          className="input"
          placeholder="Enter number"
        />
      </FieldWrap>
    )
  }

  // ── Default: text input ───────────────────────────────────────────────────
    return (
      <FieldWrap config={config} error={error} disabled={disabled}>
        <input
          type="text"
          value={textValue}
          onChange={e => onChange(applyInput(e.target.value))}
          readOnly={showMasked}
          disabled={disabled}
          className="input"
          placeholder={maskPat ? (config.maskPlaceholder || config.label) : config.label}
          style={caseStyle}
        />
      </FieldWrap>
    )
  }

  const content = renderContent()

  if (highlighted) {
    return (
      <div className="relative rounded-xl p-3 bg-amber-50/70 border-2 border-amber-400 ring-4 ring-amber-200/50 shadow-sm transition-all duration-300">
        {highlightInfo && (
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-900 bg-amber-200/80 border border-amber-300 px-2 py-0.5 rounded-md mb-2 w-fit">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-600 animate-pulse" />
            <span>Changed:</span>
            {highlightInfo.old !== undefined && (
              <span className="line-through text-slate-500 font-normal">{String(highlightInfo.old ?? '—')}</span>
            )}
            <span className="text-amber-700">→</span>
            <span className="font-bold text-amber-950">{String(highlightInfo.new ?? '—')}</span>
          </div>
        )}
        {content}
      </div>
    )
  }

  return content
}

// ─── Label + help + error wrapper ────────────────────────────────────────────
function FieldWrap({ config, error, inline = false, labelPosition = 'top', iconEl = null, disabled = false, children }: { config?: any; error?: any; inline?: boolean; labelPosition?: string; iconEl?: any; disabled?: boolean; children?: any }) {
  if (labelPosition === 'left' && !inline) {
    return (
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem' }}>
        <label className="label flex-shrink-0" style={{ width: '8rem', paddingTop: '0.375rem', textAlign: 'right', marginBottom: 0 }}>
          {iconEl && React.createElement(iconEl, { className: 'h-3.5 w-3.5 text-indigo-400 inline-block mr-1 align-middle' })}
          <span className={disabled ? 'text-slate-400' : ''}>{config.label}</span>
          {config.required && <span className="text-red-500 ml-0.5">*</span>}
        </label>
        <div style={{ flex: 1, minWidth: 0 }}>
          {children}
          {error && <p className="text-xs text-red-500 mt-1 field-error-in">{error}</p>}
          {config.helpText && config.helpText !== 'None' && (
            <p className="text-xs text-slate-400 mt-1">{config.helpText}</p>
          )}
        </div>
      </div>
    )
  }
  return (
    <div>
      <label className={`label ${inline ? 'flex items-center gap-2 cursor-pointer' : ''}`}>
        {inline ? (
          <>
            {children}
            {iconEl && React.createElement(iconEl, { className: 'h-3.5 w-3.5 text-indigo-400 inline-block mr-1 align-middle' })}
            <span className={disabled ? 'text-slate-400' : ''}>{config.label}</span>
            {config.required && <span className="text-red-500">*</span>}
          </>
        ) : (
          <>
            {iconEl && React.createElement(iconEl, { className: 'h-3.5 w-3.5 text-indigo-400 inline-block mr-1 align-middle' })}
            <span className={disabled ? 'text-slate-400' : ''}>{config.label}</span>
            {config.required && <span className="text-red-500 ml-0.5">*</span>}
          </>
        )}
      </label>
      {!inline && children}
      {error && <p className="text-xs text-red-500 mt-1">{error}</p>}
      {config.helpText && config.helpText !== 'None' && (
        <p className="text-xs text-slate-400 mt-1">{config.helpText}</p>
      )}
    </div>
  )
}
