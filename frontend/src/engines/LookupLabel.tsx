/**
 * LookupLabel — resolves a FK id to its display label in list views.
 *
 * Uses React Query with a long staleTime so repeated IDs in a list
 * don't fire duplicate requests — all cached after first fetch.
 *
 * Props:
 *   refType    — "MASTER" | "FORM"
 *   refTarget  — master table name OR form table_code
 *   id         — the stored FK value (integer)
 *   fallback   — what to show if id is null/undefined (default "—")
 */
import React from 'react'
import { useQuery } from '@tanstack/react-query'
import client from '../core/api/client'

export default function LookupLabel({ refType, refTarget, id, displayFields, fallback = '—' }: { refType?: any; refTarget?: any; id?: any; displayFields?: any; fallback?: string }) {
  const { data: label, isLoading } = useQuery({
    queryKey: ['lookup-label', refType, refTarget, id, displayFields],
    queryFn: async () => {
      if (!id && id !== 0) return null
      if (refType === 'LOOKUP') {
        const res = await client.get(`/lookups/${refTarget}/resolve?id=${id}`)
        return res.data?.display ?? null
      }
      if (refType === 'CODE_MASTER') {
        const res = await client.get(`/code-master/resolve/${id}`)
        return res.data?.display ?? null
      }
      const url = refType === 'MASTER'
        ? `/masters/${refTarget}/lookup?id=${id}${displayFields ? '&display_fields=' + encodeURIComponent(displayFields) : ''}`
        : `/forms/${refTarget.replace(/_/g, '-')}/lookup?id=${id}`
      const res = await client.get(url)
      const items = Array.isArray(res.data) ? res.data : []
      const item = items[0]
      if (!item) return null
      // Build label from the requested display columns (FORM refs whose number
      // column isn't `record_number`, e.g. estimate_number, need this); else the server display.
      if (displayFields) {
        const lbl = displayFields.split(',').map(k => k.trim()).map(k => item[k])
          .filter(v => v !== null && v !== undefined && v !== '').join(' — ')
        if (lbl) return lbl
      }
      return item.display ?? null
    },
    enabled:   !!refTarget && (id !== null && id !== undefined),
    staleTime: 5 * 60 * 1000,   // cache 5 minutes — many rows share the same master values
    gcTime:    10 * 60 * 1000,
  })

  if (!id && id !== 0) return <span className="text-slate-300">{fallback}</span>
  if (isLoading) return <span className="text-slate-300 animate-pulse">…</span>
  return <span>{label ?? id}</span>
}
