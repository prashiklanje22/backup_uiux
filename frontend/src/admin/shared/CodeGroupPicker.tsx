import React, { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Search, X, Check, ChevronRight, Database, BookOpen, Loader2, MousePointerClick } from 'lucide-react'
import client from '../../core/api/client'

export default function CodeGroupPicker({ groups, value, onChange }) {
  const [open, setOpen]          = useState(false)
  const [search, setSearch]      = useState('')
  const [previewGid, setPreview] = useState<any>(null)
  const queryClient = useQueryClient()

  const onOpen = () => {
    const selGid = value ? Number(value) : null
    setPreview(selGid)
    setOpen(true)
    groups.forEach(g => {
      queryClient.prefetchQuery({
        queryKey: ['cm-preview', g.children_group_id],
        queryFn:  () => client.get(`/code-master/by-group/${g.children_group_id}`).then(r => r.data),
        staleTime: 120_000,
      })
    })
  }
  const onClose = () => { setOpen(false); setSearch('') }

  const displayGid = previewGid ?? (value ? Number(value) : null)

  const { data: previewValues = [], isFetching: pvFetching } = useQuery({
    queryKey: ['cm-preview', displayGid],
    queryFn:  () => client.get(`/code-master/by-group/${displayGid}`).then(r => r.data),
    enabled:  !!displayGid,
    staleTime: 120_000,
  })

  const filtered = groups.filter(g =>
    g.group_name.toLowerCase().includes(search.toLowerCase())
  )
  const selectedGroup = groups.find(g => String(g.children_group_id) === String(value))
  const previewGroup  = groups.find(g => g.children_group_id === displayGid)

  return (
    <>
      {/* ── Trigger button ── */}
      <button
        type="button"
        onClick={onOpen}
        className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-all"
        style={{
          background: 'var(--input-bg,#f8fafc)',
          border: '1px solid var(--input-border,#e2e8f0)',
          color: selectedGroup ? '#1e293b' : '#94a3b8',
        }}
      >
        <Database className="w-3.5 h-3.5 flex-shrink-0" style={{ color: '#6366f1' }} />
        <span className="flex-1 text-left truncate font-medium">
          {selectedGroup ? selectedGroup.group_name : 'Browse & select a code group…'}
        </span>
        {selectedGroup && (
          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full flex-shrink-0"
            style={{ background: '#e0e7ff', color: '#4338ca' }}>
            {selectedGroup.count} values
          </span>
        )}
        <ChevronRight className="w-3.5 h-3.5 flex-shrink-0" style={{ color: '#94a3b8' }} />
      </button>

      {/* ── Full browse modal ── */}
      {open && (
        <div
          className="fixed inset-0 flex items-center justify-center"
          style={{ zIndex: 99999, background: 'rgba(15,23,42,0.5)', backdropFilter: 'blur(3px)' }}
          onClick={e => { if (e.target === e.currentTarget) onClose() }}
        >
          <div style={{
            width: 720, height: 520,
            background: '#fff', borderRadius: 16,
            boxShadow: '0 24px 64px rgba(15,23,42,0.24)',
            display: 'flex', flexDirection: 'column', overflow: 'hidden',
          }}>

            {/* Header */}
            <div style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              padding: '14px 20px', borderBottom: '1px solid #e2e8f0',
              background: 'linear-gradient(135deg,#6366f1,#8b5cf6)',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Database className="w-4 h-4" style={{ color: '#fff' }} />
                <span style={{ color: '#fff', fontWeight: 700, fontSize: 14 }}>Select Code Master Group</span>
                <span style={{ color: 'rgba(255,255,255,0.6)', fontSize: 11 }}>{groups.length} groups available</span>
              </div>
              <button type="button" onClick={onClose}
                style={{ background: 'rgba(255,255,255,0.2)', border: 'none', borderRadius: 8, padding: '4px 8px', cursor: 'pointer' }}>
                <X className="w-4 h-4" style={{ color: '#fff' }} />
              </button>
            </div>

            {/* Body — two panels */}
            <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>

              {/* ── Left: group list ── */}
              <div style={{ width: 260, borderRight: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', background: '#f8fafc' }}>

                {/* Search + Entity filter */}
                <div style={{ padding: '10px', borderBottom: '1px solid #e2e8f0' }}>
                  <div style={{
                    display: 'flex', alignItems: 'center', gap: 7,
                    background: '#fff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '7px 10px',
                  }}>
                    <Search className="w-3.5 h-3.5 flex-shrink-0" style={{ color: '#94a3b8' }} />
                    <input
                      autoFocus
                      type="text"
                      placeholder="Search groups…"
                      value={search}
                      onChange={e => setSearch(e.target.value)}
                      style={{ border: 'none', outline: 'none', background: 'transparent', fontSize: 12, flex: 1, color: '#1e293b' }}
                    />
                    {search && (
                      <button type="button" onClick={() => setSearch('')}
                        style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, lineHeight: 1 }}>
                        <X className="w-3 h-3" style={{ color: '#94a3b8' }} />
                      </button>
                    )}
                  </div>

                  <p style={{ fontSize: 10, color: '#94a3b8', marginTop: 4, paddingLeft: 2 }}>
                    {filtered.length} of {groups.length} group{groups.length !== 1 ? 's' : ''}
                  </p>
                </div>

                {/* Group rows */}
                <div style={{ flex: 1, overflowY: 'auto' }}>
                  {filtered.length === 0 && (
                    <p style={{ textAlign: 'center', color: '#94a3b8', fontSize: 12, paddingTop: 24 }}>No groups found</p>
                  )}
                  {filtered.map(g => {
                    const isSel  = String(g.children_group_id) === String(value)
                    const isPrev = g.children_group_id === displayGid
                    return (
                      <button
                        key={g.children_group_id}
                        type="button"
                        onMouseEnter={() => setPreview(g.children_group_id)}
                        onClick={() => { onChange(String(g.children_group_id)); setPreview(g.children_group_id) }}
                        style={{
                          width: '100%', display: 'flex', alignItems: 'center', gap: 9,
                          padding: '9px 12px', border: 'none', cursor: 'pointer', textAlign: 'left',
                          background: isSel ? '#eef2ff' : isPrev ? '#f1f5f9' : 'transparent',
                          borderLeft: isSel ? '3px solid #6366f1' : '3px solid transparent',
                          transition: 'background 0.1s',
                        }}
                      >
                        <div style={{
                          width: 15, height: 15, borderRadius: 3, flexShrink: 0,
                          border: isSel ? '2px solid #6366f1' : '1.5px solid #cbd5e1',
                          background: isSel ? '#6366f1' : '#fff',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                        }}>
                          {isSel && <Check className="w-2.5 h-2.5" style={{ color: '#fff' }} />}
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <span style={{
                            display: 'block', fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                            fontWeight: isSel ? 600 : 400, color: isSel ? '#4338ca' : '#334155',
                          }}>
                            {g.group_name}
                          </span>
                          {g.entity && (
                            <span style={{ fontSize: 9, color: '#7c3aed', background: '#f3e8ff', padding: '0 5px', borderRadius: 4, fontWeight: 600 }}>
                              {g.entity}
                            </span>
                          )}
                        </div>
                        <span style={{
                          fontSize: 10, flexShrink: 0,
                          background: isSel ? '#c7d2fe' : '#f1f5f9',
                          color: isSel ? '#4338ca' : '#94a3b8',
                          padding: '1px 6px', borderRadius: 999, fontWeight: 600,
                        }}>
                          {g.count}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* ── Right: group content preview ── */}
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                {!displayGid ? (
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                    <MousePointerClick className="w-8 h-8" style={{ color: '#e2e8f0' }} />
                    <p style={{ color: '#94a3b8', fontSize: 13 }}>Hover a group to preview its values</p>
                  </div>
                ) : (
                  <>
                    <div style={{
                      padding: '10px 16px', borderBottom: '1px solid #e2e8f0',
                      display: 'flex', alignItems: 'center', gap: 8, background: '#f8fafc',
                    }}>
                      <BookOpen className="w-3.5 h-3.5 flex-shrink-0" style={{ color: '#6366f1' }} />
                      <span style={{ fontWeight: 700, fontSize: 13, color: '#1e293b', flex: 1 }}>
                        {previewGroup?.group_name}
                      </span>
                      {pvFetching
                        ? <Loader2 className="w-3.5 h-3.5 animate-spin" style={{ color: '#94a3b8' }} />
                        : <span style={{ fontSize: 11, color: '#94a3b8' }}>{previewValues.length} values</span>
                      }
                    </div>

                    <div style={{ flex: 1, overflowY: 'auto' }}>
                      {!pvFetching && previewValues.length === 0 && (
                        <p style={{ textAlign: 'center', color: '#94a3b8', fontSize: 12, paddingTop: 24 }}>
                          No values in this group yet
                        </p>
                      )}
                      {previewValues.map((v, i) => (
                        <div key={v.code_mst_id} style={{
                          display: 'flex', alignItems: 'center', gap: 10,
                          padding: '7px 16px',
                          background: i % 2 === 0 ? '#fff' : '#f8fafc',
                          borderBottom: '1px solid #f1f5f9',
                        }}>
                          <span style={{ width: 22, fontSize: 10, color: '#cbd5e1', fontFamily: 'monospace', flexShrink: 0 }}>
                            {i + 1}
                          </span>
                          <span style={{ flex: 1, fontSize: 12, fontWeight: 500, color: '#1e293b' }}>
                            {v.code_desc}
                          </span>
                          {v.display_code && (
                            <span style={{ fontSize: 10, fontFamily: 'monospace', color: '#0284c7', background: '#e0f2fe', padding: '1px 6px', borderRadius: 4, flexShrink: 0 }}>
                              {v.display_code}
                            </span>
                          )}
                          <span style={{ fontSize: 10, color: '#cbd5e1', fontFamily: 'monospace', flexShrink: 0 }}>
                            #{v.code_mst_id}
                          </span>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Footer */}
            <div style={{
              padding: '12px 20px', borderTop: '1px solid #e2e8f0',
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              background: '#f8fafc',
            }}>
              <div>
                {value
                  ? <span style={{ fontSize: 12, color: '#4338ca', fontWeight: 500 }}>✓ Selected: <strong>{selectedGroup?.group_name}</strong></span>
                  : <span style={{ fontSize: 12, color: '#94a3b8' }}>No group selected yet</span>
                }
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                {value && (
                  <button type="button" onClick={() => { onChange(''); onClose() }}
                    style={{ fontSize: 12, color: '#ef4444', background: 'none', border: '1px solid #fecaca', borderRadius: 8, padding: '6px 14px', cursor: 'pointer', fontWeight: 500 }}>
                    Clear
                  </button>
                )}
                <button type="button" onClick={onClose}
                  style={{ fontSize: 13, color: '#475569', background: '#fff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '6px 16px', cursor: 'pointer', fontWeight: 500 }}>
                  Cancel
                </button>
                <button type="button" onClick={onClose} disabled={!value}
                  style={{
                    fontSize: 13, fontWeight: 600, color: '#fff',
                    background: value ? 'linear-gradient(135deg,#6366f1,#8b5cf6)' : '#e2e8f0',
                    border: 'none', borderRadius: 8, padding: '6px 20px', cursor: value ? 'pointer' : 'default',
                  }}>
                  {value ? 'Done' : 'Select a group'}
                </button>
              </div>
            </div>

          </div>
        </div>
      )}
    </>
  )
}
