// Shared API envelope types.

/** Standard list response: { items, total? }. */
export interface ApiList<T> {
  items: T[]
  total?: number
  page?: number
  page_size?: number
}

/** Shape of an axios error payload we commonly read (`e.response.data.detail`). */
export interface ApiErrorBody {
  detail?: string | Array<{ msg?: string; [k: string]: unknown }>
  [key: string]: unknown
}
