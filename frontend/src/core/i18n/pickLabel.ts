/**
 * Read a form-label value that may be stored EITHER as a plain string
 * (legacy — e.g. "Vendor GSTIN") OR as a JSON translations dict
 * ({"en":"Vendor GSTIN","hi":"विक्रेता जीएसटीआईएन"}). Also tolerates the
 * dict serialised into a JSON string (which is how it arrives when the
 * backend emits it via {@link tojson}).
 *
 * Order:
 *   1. If dict → dict[locale] ?? dict.en ?? first non-empty value
 *   2. If string that looks like a JSON object → parse then treat as dict
 *   3. Else return the string as-is
 */
export function pickLabel(
  raw: unknown,
  locale: string,
  defaultLocale: string = 'en',
): string {
  if (raw == null) return ''
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    const d = raw as Record<string, unknown>
    const pick = d[locale] ?? d[defaultLocale] ?? Object.values(d).find(v => !!v)
    return pick == null ? '' : String(pick)
  }
  if (typeof raw === 'string') {
    const s = raw.trim()
    if (s.startsWith('{') && s.endsWith('}')) {
      try {
        const parsed = JSON.parse(s)
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return pickLabel(parsed, locale, defaultLocale)
        }
      } catch { /* fall through: not JSON */ }
    }
    return raw
  }
  return String(raw)
}
