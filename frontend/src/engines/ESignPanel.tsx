/**
 * ESignPanel — record-level e-signature UI.
 * Shows the configured level, a Sign action, and the signature log with a
 * tamper indicator. Renders nothing when e-signing is disabled for the form
 * or when the record isn't saved yet.
 */
import React from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { ShieldCheck, ShieldAlert, PenLine, Loader2, CheckCircle2, AlertTriangle } from 'lucide-react'
import { esignApi } from '../core/api/esignApi'
import { toast } from 'sonner'

export default function ESignPanel({ tableCode, recordId }: { tableCode?: any; recordId?: any }) {
  const qc = useQueryClient()
  const enabled = !!(tableCode && recordId)

  const { data, isLoading } = useQuery({
    queryKey: ['esign-status', tableCode, recordId],
    queryFn:  () => esignApi.status(tableCode, recordId),
    enabled,
  })

  const signMut = useMutation({
    mutationFn: () => esignApi.sign(tableCode, recordId),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['esign-status', tableCode, recordId] })
      toast.success(r.pending ? 'Signature requested (provider)' : 'Record signed')
    },
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Signing failed'),
  })

  if (!enabled || isLoading) return null
  const cfg = data?.config
  if (!cfg?.enabled) return null   // e-signing not configured for this form

  const sigs = data?.signatures || []
  const valid = data?.valid

  return (
    <div className="rounded-xl border border-rose-200 bg-rose-50/40 p-4 mt-4">
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs font-bold uppercase tracking-widest text-rose-700 flex items-center gap-1.5">
          <ShieldCheck className="h-3.5 w-3.5" /> Digital Signature
          <span className="text-[10px] font-semibold text-rose-500 bg-white border border-rose-200 px-1.5 py-0.5 rounded-full">{cfg.level}</span>
        </p>
        <button
          onClick={() => signMut.mutate()}
          disabled={signMut.isPending}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-50">
          {signMut.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PenLine className="h-3.5 w-3.5" />}
          {sigs.length && cfg.level === 'L1' ? 'Re-sign' : 'Sign'}
        </button>
      </div>

      {sigs.length === 0 ? (
        <p className="text-[11px] text-slate-500">Not signed yet.</p>
      ) : (
        <>
          <div className={`text-[11px] font-medium mb-2 inline-flex items-center gap-1 ${valid ? 'text-emerald-700' : 'text-amber-700'}`}>
            {valid ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
            {valid ? 'Signature valid — record unchanged since signing' : 'Record changed after signing — signature no longer valid'}
          </div>
          <div className="space-y-1">
            {sigs.map(s => (
              <div key={s.id} className="flex items-center gap-2 text-[11px] text-slate-600 bg-white border border-slate-100 rounded-lg px-2.5 py-1.5">
                {s.valid ? <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" /> : <ShieldAlert className="h-3.5 w-3.5 text-amber-500" />}
                <span className="font-medium">{s.signer_name || `User #${s.signer_id}`}</span>
                {s.signer_role && <span className="text-slate-400">· {s.signer_role}</span>}
                <span className="text-slate-400 ml-auto">{s.signed_at ? new Date(s.signed_at).toLocaleString('en-IN') : ''}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
