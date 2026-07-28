import { useQuery } from '@tanstack/react-query'
import client from '../core/api/client'

/**
 * Resolve a date config string to an ISO date string (YYYY-MM-DD).
 * Supports: 'today', 'today-3', 'today+7', or a literal 'YYYY-MM-DD'.
 */
export function resolveDate(config) {
  if (!config) return null
  const s = String(config).trim().toLowerCase()
  if (s === 'today') return new Date().toISOString().split('T')[0]
  const m = s.match(/^today([+-]\d+)$/)
  if (m) {
    const d = new Date()
    d.setDate(d.getDate() + parseInt(m[1], 10))
    return d.toISOString().split('T')[0]
  }
  return config  // literal date
}

/**
 * Runtime validation engine — fetches rules from cfg_gen_validations and applies
 * them on top of the static required-field check already in generated forms.
 *
 * Usage (in any generated form page):
 *   const { validateAll, getDateConstraints } = useFormValidation('budget_estimate', FIELD_CONFIG)
 *   // in validate():      const errs = validateAll(form)
 *   // in FieldRenderer:   {...getDateConstraints(cfg.code)}
 */
export function useFormValidation(tableCode, fieldConfig) {
  const { data: rules = [] } = useQuery({
    queryKey: ['field-validations', tableCode],
    queryFn: () => client.get(`/field-config/tables/${tableCode}/validations`).then(r => r.data),
    enabled: !!tableCode,
    staleTime: 5 * 60_000,
  })

  function validateAll(formData) {
    const errs: any = {}

    // ── 1. Required (from static FIELD_CONFIG) ──────────────────────────────
    if (fieldConfig) {
      Object.values(fieldConfig).forEach((cfg: any) => {
        const v = formData[cfg.code]
        if (cfg.required && (v === null || v === undefined || v === ''))
          errs[cfg.code] = `${cfg.label} is required`
      })
    }

    // ── 2. Rule-based validations (from DB) ─────────────────────────────────
    rules.forEach(({ column_code, rule_type, rule_value, error_message }) => {
      const raw = formData[column_code]
      if (raw === null || raw === undefined || raw === '') return   // empty: let required handle it

      const num = parseFloat(raw)

      switch (rule_type) {
        case 'MIN': {
          const min = parseFloat(rule_value)
          if (!isNaN(num) && !isNaN(min) && num < min)
            errs[column_code] = error_message || `Value must be at least ${min.toLocaleString('en-IN')}`
          break
        }
        case 'MAX': {
          const max = parseFloat(rule_value)
          if (!isNaN(num) && !isNaN(max) && num > max)
            errs[column_code] = error_message || `Value must not exceed ${max.toLocaleString('en-IN')}`
          break
        }
        case 'MIN_DATE': {
          const minD = resolveDate(rule_value)
          if (minD && String(raw) < minD)
            errs[column_code] = error_message || `Date must be on or after ${minD}`
          break
        }
        case 'MAX_DATE': {
          const maxD = resolveDate(rule_value)
          if (maxD && String(raw) > maxD)
            errs[column_code] = error_message || `Date must be on or before ${maxD}`
          break
        }
        case 'MIN_LENGTH': {
          const min = parseInt(rule_value, 10)
          if (String(raw).length < min)
            errs[column_code] = error_message || `Minimum ${min} characters required`
          break
        }
        case 'MAX_LENGTH': {
          const max = parseInt(rule_value, 10)
          if (String(raw).length > max)
            errs[column_code] = error_message || `Maximum ${max} characters allowed`
          break
        }
        case 'REGEX': {
          try {
            if (!new RegExp(rule_value).test(String(raw)))
              errs[column_code] = error_message || 'Invalid format'
          } catch { /* bad regex — skip */ }
          break
        }
        case 'CANNOT_EXCEED': {
          const refNum = parseFloat(formData[rule_value])
          if (!isNaN(num) && !isNaN(refNum) && num > refNum)
            errs[column_code] = error_message || `Cannot exceed ${rule_value}`
          break
        }
        case 'REQUIRED_IF': {
          const [refField, triggerVal] = (rule_value || '').split('=')
          // eslint-disable-next-line eqeqeq
          if (String(formData[refField]) == triggerVal && (raw === null || raw === undefined || raw === ''))
            errs[column_code] = error_message || 'This field is required'
          break
        }
        default: break
      }
    })

    return errs
  }

  /**
   * Returns { dateMin, dateMax } for a given field code, resolved to ISO date strings.
   * Spread directly onto <FieldRenderer> for DATE fields.
   */
  function getDateConstraints(fieldCode) {
    const minRule = rules.find(r => r.column_code === fieldCode && r.rule_type === 'MIN_DATE')
    const maxRule = rules.find(r => r.column_code === fieldCode && r.rule_type === 'MAX_DATE')
    return {
      dateMin: minRule ? resolveDate(minRule.rule_value) : undefined,
      dateMax: maxRule ? resolveDate(maxRule.rule_value) : undefined,
    }
  }

  /**
   * Returns the resolved ISO date string for the DEFAULT_DATE rule of a field, or null.
   * Used to pre-fill date fields when opening a new record.
   */
  function getDateDefault(fieldCode) {
    const rule = rules.find(r => r.column_code === fieldCode && r.rule_type === 'DEFAULT_DATE')
    return rule ? resolveDate(rule.rule_value) : null
  }

  return { validateAll, rules, getDateConstraints, getDateDefault }
}
