/**
 * Masking utilities — shared by FieldRenderer (input mask) and the list/detail
 * renderers (privacy mask).
 *
 * Two independent concerns:
 *  1. Input mask  — formats a value into a pattern as the user types. The RAW
 *     (unformatted) value is what gets stored; the formatted value is display-only.
 *  2. Privacy mask — hides part of a stored value when shown on list/detail
 *     (e.g. account ••••1234). Never changes the stored value.
 *
 * Pattern tokens: 9 = digit, A = letter, * = alphanumeric. Any other char is a
 * literal separator inserted automatically (space, /, -, …).
 */

// ── Input-mask presets ────────────────────────────────────────────────────────
export const MASK_PRESETS: Record<string, { label: string; pattern: string; hint: string }> = {
  PAN:     { label: 'PAN',            pattern: 'AAAAA9999A',        hint: 'ABCDE1234F' },
  AADHAAR: { label: 'Aadhaar',        pattern: '9999 9999 9999',   hint: '1234 5678 9012' },
  GSTIN:   { label: 'GSTIN',          pattern: '99AAAAA9999A9A9',  hint: '22ABCDE1234F1Z5' },
  IFSC:    { label: 'IFSC',           pattern: 'AAAA0999999',      hint: 'SBIN0001234' },
  MOBILE:  { label: 'Mobile (10)',    pattern: '99999 99999',      hint: '98765 43210' },
  PINCODE: { label: 'PIN code',       pattern: '999999',           hint: '560001' },
  ACCOUNT: { label: 'Account number', pattern: '9999999999999999', hint: 'digits only' },
}

export const MASK_TYPE_OPTIONS = [
  { value: 'NONE',   label: 'No input mask' },
  ...Object.entries(MASK_PRESETS).map(([value, p]) => ({ value, label: p.label })),
  { value: 'CUSTOM', label: 'Custom pattern…' },
]

export function maskPatternFor(maskType?: string | null, maskPattern?: string | null): string | null {
  if (!maskType || maskType === 'NONE') return null
  if (maskType === 'CUSTOM') return (maskPattern || '').trim() || null
  return MASK_PRESETS[maskType]?.pattern || null
}

const isTok = (c: string) => c === '9' || c === 'A' || c === '*'
const okFor = (tok: string, c: string) =>
  tok === '9' ? /[0-9]/.test(c) : tok === 'A' ? /[A-Za-z]/.test(c) : /[0-9A-Za-z]/.test(c)

/** Strip formatting → the raw characters that fill the pattern's tokens. */
export function stripToRaw(value: any): string {
  return String(value ?? '').replace(/[^0-9A-Za-z]/g, '')
}

/** Format a raw value into the pattern for display (partial input allowed). */
export function formatByPattern(value: any, pattern: string): string {
  const raw = stripToRaw(value)
  if (!pattern) return String(value ?? '')
  let out = '', ri = 0
  for (let pi = 0; pi < pattern.length && ri < raw.length; pi++) {
    const p = pattern[pi]
    if (isTok(p)) {
      // skip raw chars that don't fit this token type
      while (ri < raw.length && !okFor(p, raw[ri])) ri++
      if (ri < raw.length) { out += raw[ri]; ri++ }
    } else {
      out += p // literal separator
    }
  }
  return out
}

/** Apply an input mask; returns { display, raw }. raw is what to store. */
export function applyInputMask(value: any, maskType?: string | null, maskPattern?: string | null) {
  const pattern = maskPatternFor(maskType, maskPattern)
  const raw = stripToRaw(value)
  return pattern ? { display: formatByPattern(raw, pattern), raw } : { display: String(value ?? ''), raw: String(value ?? '') }
}

// ── Privacy (display) mask ──────────────────────────────────────────────────
export const DATA_MASK_MODES = [
  { value: 'NONE',   label: 'Not masked' },
  { value: 'LAST',   label: 'Show last N (••••1234)' },
  { value: 'FIRST',  label: 'Show first N (ABCD••••)' },
  { value: 'MIDDLE', label: 'Show ends (AB••••34)' },
  { value: 'FULL',   label: 'Fully masked (••••••)' },
]

/** Mask a stored value for display on list/detail. Never mutates the stored value. */
export function applyDisplayMask(
  value: any,
  mode?: string | null,
  visible?: number | null,
  maskChar?: string | null,
): string {
  const s = value == null ? '' : String(value)
  if (!mode || mode === 'NONE' || s === '') return s
  const ch = (maskChar && maskChar[0]) || '•'
  const n = Math.max(0, visible ?? 4)
  const fill = (k: number) => ch.repeat(Math.max(0, k))
  if (mode === 'FULL') return fill(s.length || 4)
  if (s.length <= n) return fill(s.length)  // too short to safely reveal
  if (mode === 'LAST')  return fill(s.length - n) + s.slice(-n)
  if (mode === 'FIRST') return s.slice(0, n) + fill(s.length - n)
  if (mode === 'MIDDLE') {
    if (s.length <= n * 2) return fill(s.length)
    return s.slice(0, n) + fill(s.length - n * 2) + s.slice(-n)
  }
  return s
}
