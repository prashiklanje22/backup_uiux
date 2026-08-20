// Deployment-wide number formatting, config-driven (env: NUMBER_FORMAT).
// IND = Indian grouping (1,00,000.00) via en-IN locale.
// INT = International grouping (100,000.00) via en-US locale.
// This is intentionally NOT tied to the UI locale — a Hindi user in India can
// still see either grouping, and vice versa. Grouping is a deployment concern.
export type NumberFormat = 'IND' | 'INT'

const localeFor: Record<NumberFormat, string> = {
  IND: 'en-IN',
  INT: 'en-US',
}

export function formatNumber(value: number | null | undefined, fmt: NumberFormat = 'IND',
                             opts: Intl.NumberFormatOptions = {}): string {
  if (value == null || Number.isNaN(value)) return ''
  return new Intl.NumberFormat(localeFor[fmt] || 'en-IN', opts).format(value)
}

export function formatCurrency(value: number | null | undefined, fmt: NumberFormat = 'IND',
                               currency: string = 'INR'): string {
  if (value == null || Number.isNaN(value)) return ''
  return new Intl.NumberFormat(localeFor[fmt] || 'en-IN', {
    style: 'currency', currency, maximumFractionDigits: 2,
  }).format(value)
}
