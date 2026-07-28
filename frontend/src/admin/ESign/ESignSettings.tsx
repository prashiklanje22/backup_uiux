/**
 * E-Signing Settings — admin configures the signature level.
 *   • Global default (scope __GLOBAL__)
 *   • Per-form overrides
 * Levels: L1 (status + hash), L2 (multi-signer + verify), L3 (external provider).
 */
import React, { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { ShieldCheck, Loader2, Plus, Trash2, Save } from 'lucide-react'
import { esignApi } from '../../core/api/esignApi'
import { adminApi } from '../../core/api/adminApi'
import { toast } from 'sonner'

const GLOBAL = '__GLOBAL__'
const LEVELS = [
  { value: 'L1', label: 'L1 — Status + hash', desc: 'Single signer, SHA-256 record hash. No PKI.' },
  { value: 'L2', label: 'L2 — Multi-signer',  desc: 'Multiple signers + tamper verify.' },
  { value: 'L3', label: 'L3 — External provider', desc: 'Aadhaar eSign / DSC / DocuSign adapter (needs provider config).' },
]

function LevelSelect({ value, onChange }) {
  return (
    <select value={value} onChange={e => onChange(e.target.value)} className="input text-sm">
      {LEVELS.map(l => <option key={l.value} value={l.value}>{l.label}</option>)}
    </select>
  )
}

export default function ESignSettings() {
  const qc = useQueryClient()
  const { data: configs = [], isLoading } = useQuery({ queryKey: ['esign-config'], queryFn: esignApi.listConfig })
  const { data: forms = [] } = useQuery({ queryKey: ['esign-forms'], queryFn: () => adminApi.listTables?.() ?? [] })

  const saveMut = useMutation({
    mutationFn: esignApi.saveConfig,
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['esign-config'] }); toast.success('E-sign config saved') },
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Save failed'),
  })

  const global = configs.find(c => c.scope_code === GLOBAL) || { scope_code: GLOBAL, enabled: false, level: 'L1', provider: null, provider_config: {} }
  const overrides = configs.filter(c => c.scope_code !== GLOBAL)

  const [g, setG] = useState<any>(null)
  const gv = g ?? global

  const [newScope, setNewScope] = useState('')
  const [formSearch, setFormSearch] = useState('')
  const [formOpen, setFormOpen] = useState(false)

  const formList = Array.isArray(forms) ? forms : []
  const overrideScopes = new Set(overrides.map(o => o.scope_code))
  const _fq = formSearch.trim().toLowerCase()
  const filteredForms = formList.filter(f =>
    !overrideScopes.has(f.table_code) && (
      !_fq ||
      (f.display_name || '').toLowerCase().includes(_fq) ||
      (f.table_code || '').toLowerCase().includes(_fq)
    )
  )
  const selectedForm = formList.find(f => f.table_code === newScope)

  return (
    <div className="min-h-full bg-slate-50/70 p-6 max-w-4xl">
      <div className="flex items-center gap-3 mb-6">
        <div className="h-10 w-10 rounded-xl bg-rose-500 flex items-center justify-center shadow-md shadow-rose-200">
          <ShieldCheck className="h-5 w-5 text-white" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-slate-900">E-Signing</h1>
          <p className="text-sm text-slate-400">Configure digital-signature level globally or per form.</p>
        </div>
      </div>

      {isLoading ? (
        <div className="flex items-center gap-2 text-slate-400 text-sm"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>
      ) : (
        <>
          {/* Global default */}
          <div className="bg-white rounded-2xl ring-1 ring-slate-200/80 shadow-sm p-5 mb-6">
            <p className="text-xs font-bold uppercase tracking-widest text-slate-400 mb-3">Global default</p>
            <div className="flex flex-wrap items-end gap-4">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={!!gv.enabled}
                  onChange={e => setG({ ...gv, enabled: e.target.checked })}
                  className="h-4 w-4 rounded text-rose-600" />
                Enable e-signing
              </label>
              <div className="min-w-[220px]">
                <label className="text-[11px] font-medium text-slate-500 block mb-1">Level</label>
                <LevelSelect value={gv.level} onChange={v => setG({ ...gv, level: v })} />
              </div>
              {gv.level === 'L3' && (
                <div className="min-w-[180px]">
                  <label className="text-[11px] font-medium text-slate-500 block mb-1">Provider key</label>
                  <input className="input text-sm" placeholder="e.g. aadhaar_esign"
                    value={gv.provider || ''} onChange={e => setG({ ...gv, provider: e.target.value })} />
                </div>
              )}
              <button onClick={() => saveMut.mutate({ ...gv, scope_code: GLOBAL })}
                disabled={saveMut.isPending}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-50">
                {saveMut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save
              </button>
            </div>
            <p className="text-[11px] text-slate-400 mt-3">{LEVELS.find(l => l.value === gv.level)?.desc}</p>
          </div>

          {/* Per-form overrides */}
          <div className="bg-white rounded-2xl ring-1 ring-slate-200/80 shadow-sm p-5">
            <p className="text-xs font-bold uppercase tracking-widest text-slate-400 mb-3">Per-form overrides</p>

            {overrides.length === 0 ? (
              <p className="text-sm text-slate-400 mb-4">No per-form overrides — every form uses the global default.</p>
            ) : (
              <div className="space-y-2 mb-4">
                {overrides.map(o => (
                  <div key={o.scope_code} className="flex items-center gap-3 border border-slate-100 rounded-xl px-3 py-2">
                    <code className="text-xs font-mono text-slate-600 flex-1">{o.scope_code}</code>
                    <label className="flex items-center gap-1.5 text-xs">
                      <input type="checkbox" checked={!!o.enabled}
                        onChange={e => saveMut.mutate({ ...o, enabled: e.target.checked })}
                        className="h-3.5 w-3.5 rounded text-rose-600" /> enabled
                    </label>
                    <div className="w-52">
                      <LevelSelect value={o.level} onChange={v => saveMut.mutate({ ...o, level: v })} />
                    </div>
                    <button onClick={() => saveMut.mutate({ ...o, enabled: false })}
                      className="p-1.5 text-slate-300 hover:text-red-500 rounded-lg" title="Disable override">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Add override — searchable form picker */}
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <input
                  className="input text-sm w-full"
                  placeholder="Search a form to override…"
                  value={formOpen ? formSearch : (selectedForm ? `${selectedForm.display_name || selectedForm.table_code} (${selectedForm.table_code})` : formSearch)}
                  onChange={e => { setFormSearch(e.target.value); setNewScope(''); setFormOpen(true) }}
                  onFocus={() => { setFormOpen(true); setFormSearch('') }}
                  onBlur={() => setTimeout(() => setFormOpen(false), 150)}
                />
                {formOpen && (
                  <div className="absolute z-20 mt-1 w-full max-h-60 overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-lg">
                    {filteredForms.length === 0 ? (
                      <p className="px-3 py-2 text-xs text-slate-400">No matching forms</p>
                    ) : filteredForms.map(f => (
                      <button key={f.table_code} type="button"
                        onMouseDown={() => { setNewScope(f.table_code); setFormSearch(''); setFormOpen(false) }}
                        className="w-full text-left px-3 py-2 text-sm hover:bg-rose-50 flex items-center justify-between gap-2">
                        <span className="truncate">{f.display_name || f.table_code}</span>
                        <code className="text-[10px] font-mono text-slate-400 flex-shrink-0">{f.table_code}</code>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <button
                disabled={!newScope}
                onClick={() => { saveMut.mutate({ scope_code: newScope, enabled: true, level: gv.level || 'L1' }); setNewScope(''); setFormSearch('') }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-semibold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 disabled:opacity-40">
                <Plus className="h-4 w-4" /> Add override
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
