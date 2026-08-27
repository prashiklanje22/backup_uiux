import React, { useState, useEffect } from 'react'
import { ArrowLeft, Save, Loader2, CheckCircle, Plus, Star, Trash2 } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import client from '../../core/api/client'
import HeaderFooterDesigner, { HeaderFooterConfig } from './HeaderFooterDesigner'

const DEFAULT_HEADER_FOOTER: HeaderFooterConfig = {
  header: { enabled: true, logo: null, logoPosition: 'left', companyName: '', reportTitle: '', subtitle: '' },
  footer: { enabled: true, left: '', center: '', right: '', showPageNumber: true },
}

export default function HeaderFooterTemplate() {
  const navigate = useNavigate()
  const [templates, setTemplates] = useState<any[]>([])
  const [selectedId, setSelectedId] = useState<any>(null)
  const [name, setName] = useState('')
  const [config, setConfig] = useState<HeaderFooterConfig>(DEFAULT_HEADER_FOOTER)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  const loadList = async (selectAfterId?: number) => {
    const res = await client.get('/report-header-footer')
    setTemplates(res.data)
    const toSelect = selectAfterId
      ? res.data.find(t => t.id === selectAfterId)
      : res.data.find(t => t.is_primary) || res.data[0]
    if (toSelect) selectTemplate(toSelect)
    setLoading(false)
  }

  useEffect(() => { loadList() }, [])

  const selectTemplate = (t) => {
    setSelectedId(t.id)
    setName(t.name)
    setConfig(t.config || DEFAULT_HEADER_FOOTER)
  }

  const handleDropdownChange = (id) => {
    const t = templates.find(t => t.id === Number(id))
    if (t) selectTemplate(t)
  }

  const handleNew = () => {
    setSelectedId(null)
    setName('')
    setConfig(DEFAULT_HEADER_FOOTER)
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      if (selectedId) {
        await client.put(`/report-header-footer/${selectedId}`, { name, config })
        await loadList(selectedId)
      } else {
        const res = await client.post('/report-header-footer', { name, config })
        await loadList(res.data.id)
      }
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
    } finally {
      setSaving(false)
    }
  }

  const handleSetPrimary = async () => {
    if (!selectedId) return
    await client.put(`/report-header-footer/${selectedId}/set-primary`)
    loadList(selectedId)
  }

  const handleDelete = async () => {
    if (!selectedId) return
    if (!confirm('Delete this template?')) return
    await client.delete(`/report-header-footer/${selectedId}`)
    handleNew()
    loadList()
  }

  const currentIsPrimary = templates.find(t => t.id === selectedId)?.is_primary

  if (loading) return (
    <div className="p-6 flex items-center gap-2 text-slate-400">
      <Loader2 className="h-5 w-5 animate-spin" /> Loading…
    </div>
  )

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="flex items-center justify-between px-5 py-3 border-b border-slate-200 bg-white flex-shrink-0">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate('/admin/reports')} className="text-slate-500 hover:text-slate-700">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h1 className="text-base font-bold text-slate-900">Header & Footer Templates</h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-sm font-bold text-white transition-all"
            style={{ background: saved ? '#16a34a' : 'linear-gradient(135deg, #f97316, #ea580c)' }}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : saved ? <CheckCircle className="h-4 w-4" /> : <Save className="h-4 w-4" />}
            {saving ? 'Saving…' : saved ? 'Saved!' : 'Save'}
          </button>
        </div>
      </div>

      {/* Template selector row */}
      <div className="flex items-center gap-3 px-5 py-3 border-b border-slate-200 bg-slate-50 flex-shrink-0 flex-wrap">
        <label className="text-xs font-bold text-slate-500 uppercase tracking-wide">Template</label>
        <select
          value={selectedId || ''}
          onChange={e => handleDropdownChange(e.target.value)}
          className="text-sm border border-slate-200 rounded-lg px-3 py-1.5 bg-white focus:outline-none min-w-[200px]">
          {!selectedId && (
            <option value="">{templates.length === 0 ? 'Primary Template' : 'New Template'} (unsaved)</option>
          )}
          {templates.map(t => (
            <option key={t.id} value={t.id}>{t.name}{t.is_primary ? ' (Primary)' : ''}</option>
          ))}
        </select>

        <button
          onClick={handleNew}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 text-slate-600 hover:bg-white transition-colors">
          <Plus className="h-3.5 w-3.5" /> New Template
        </button>

        {selectedId && (
          <>
            <button
              onClick={handleSetPrimary}
              disabled={currentIsPrimary}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                currentIsPrimary
                  ? 'border-amber-300 bg-amber-50 text-amber-700 cursor-default'
                  : 'border-slate-200 text-slate-600 hover:bg-white'
              }`}>
              <Star className={`h-3.5 w-3.5 ${currentIsPrimary ? 'fill-amber-400 text-amber-400' : ''}`} />
              {currentIsPrimary ? 'Primary Template' : 'Set as Primary'}
            </button>
            <button
              onClick={handleDelete}
              disabled={currentIsPrimary}
              title={currentIsPrimary ? "Can't delete the Primary template" : 'Delete'}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 text-slate-500 hover:bg-red-50 hover:text-red-600 hover:border-red-200 transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
              <Trash2 className="h-3.5 w-3.5" /> Delete
            </button>
          </>
        )}
      </div>

      <div className="flex-1 overflow-y-auto bg-white">
        <div className="px-5 pt-4">
          <label className="text-xs font-bold text-slate-500 uppercase tracking-wide block mb-1">Template Name</label>
          <input
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="Enter name"
            className="text-sm border border-slate-200 rounded-lg px-3 py-1.5 w-64 focus:outline-none focus:border-indigo-300"
          />
        </div>
        <HeaderFooterDesigner config={config} onChange={setConfig} />
      </div>
    </div>
  )
}