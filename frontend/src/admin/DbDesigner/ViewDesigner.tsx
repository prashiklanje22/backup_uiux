import React, { useState, useMemo, useRef, useCallback, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { dbDesignerApi } from '../../core/api/dbDesignerApi'
import {
  Plus, Search, X, ChevronLeft, Eye, Loader2, Copy, Check,
  PenSquare, Play, LayoutGrid, GitBranch, Columns, Trash2,
  ChevronDown, Table2, Link2, Filter, Settings2, Database,
} from 'lucide-react'
import { toast } from 'sonner'

// ─── Constants ────────────────────────────────────────────────────────────────

const JOIN_TYPES = ['INNER JOIN', 'LEFT JOIN', 'RIGHT JOIN', 'FULL OUTER JOIN']
const WHERE_OPS  = ['=', '!=', '<', '>', '<=', '>=', 'LIKE', 'ILIKE', 'IS NULL', 'IS NOT NULL']

// ─── SQL Builder ──────────────────────────────────────────────────────────────

function buildSql(viewTables, joins, outputCols, whereConds) {
  if (viewTables.length === 0) return '-- Select a source table to start'

  const firstTable = viewTables[0].table_name
  const cols = outputCols.length > 0
    ? outputCols.map(c => `  ${c.table}.${c.column}${c.alias ? ` AS ${c.alias}` : ''}`).join(',\n')
    : `  ${firstTable}.*`

  let sql = `SELECT\n${cols}\nFROM ${firstTable}`

  for (const j of joins) {
    if (j.leftTable && j.leftCol && j.rightTable && j.rightCol) {
      sql += `\n${j.joinType} ${j.rightTable}\n  ON ${j.leftTable}.${j.leftCol} = ${j.rightTable}.${j.rightCol}`
    }
  }

  if (whereConds.length > 0) {
    const conds = whereConds
      .filter(w => w.column)
      .map(w => {
        const col = `${w.table}.${w.column}`
        if (w.op === 'IS NULL' || w.op === 'IS NOT NULL') return `  ${col} ${w.op}`
        return `  ${col} ${w.op} '${w.value || ''}'`
      })
    if (conds.length > 0) sql += `\nWHERE\n${conds.join('\n  AND ')}`
  }

  return sql
}

// ─── Structured Mode ──────────────────────────────────────────────────────────

function StructuredMode({ availableTables, viewTables, setViewTables, joins, setJoins, outputCols, setOutputCols, whereConds, setWhereConds }) {
  const [expandedTable, setExpandedTable] = useState<any>(null)

  const allTables = availableTables.map(t => t.table_name)
  const usedTableNames = viewTables.map(t => t.table_name)

  const addTable = (name) => {
    if (usedTableNames.includes(name)) return
    const t = availableTables.find(x => x.table_name === name)
    if (!t) return
    setViewTables(prev => [...prev, t])
  }

  const removeTable = (name) => {
    setViewTables(prev => prev.filter(t => t.table_name !== name))
    setJoins(prev => prev.filter(j => j.leftTable !== name && j.rightTable !== name))
    setOutputCols(prev => prev.filter(c => c.table !== name))
    setWhereConds(prev => prev.filter(w => w.table !== name))
  }

  const addJoin = () => {
    if (viewTables.length < 2) { toast.error('Add at least 2 tables first'); return }
    setJoins(prev => [...prev, {
      id: Date.now(),
      leftTable:  viewTables[0].table_name,
      leftCol:    viewTables[0].columns[0]?.column_name || '',
      joinType:   'INNER JOIN',
      rightTable: viewTables[1]?.table_name || '',
      rightCol:   viewTables[1]?.columns[0]?.column_name || '',
    }])
  }

  const updateJoin = (id, key, val) =>
    setJoins(prev => prev.map(j => j.id === id ? { ...j, [key]: val } : j))

  const removeJoin = (id) => setJoins(prev => prev.filter(j => j.id !== id))

  const toggleCol = (table, column) => {
    const exists = outputCols.some(c => c.table === table && c.column === column)
    if (exists) setOutputCols(prev => prev.filter(c => !(c.table === table && c.column === column)))
    else setOutputCols(prev => [...prev, { table, column, alias: '' }])
  }

  const addWhere = () => {
    if (viewTables.length === 0) return
    setWhereConds(prev => [...prev, {
      id: Date.now(),
      table:  viewTables[0].table_name,
      column: viewTables[0].columns[0]?.column_name || '',
      op:     '=',
      value:  '',
    }])
  }

  const updateWhere = (id, key, val) =>
    setWhereConds(prev => prev.map(w => w.id === id ? { ...w, [key]: val } : w))

  const removeWhere = (id) => setWhereConds(prev => prev.filter(w => w.id !== id))

  const colsForTable = (name) => availableTables.find(t => t.table_name === name)?.columns || []

  return (
    <div className="overflow-y-auto h-full p-6 space-y-6 max-w-4xl mx-auto">
      {/* Source Tables */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-[11px] font-bold text-slate-500 uppercase tracking-widest flex items-center gap-1.5">
            <Table2 className="h-3.5 w-3.5" /> Source Tables
          </h3>
        </div>
        <div className="space-y-2">
          {viewTables.map(t => (
            <div key={t.table_name}
              className="flex items-center gap-3 px-4 py-3 rounded-xl border border-emerald-200 bg-emerald-50/50">
              <div className="w-7 h-7 rounded-lg flex items-center justify-center bg-emerald-100">
                <Table2 className="h-3.5 w-3.5 text-emerald-600" />
              </div>
              <span className="text-[12px] font-mono font-semibold text-slate-700 flex-1">{t.table_name}</span>
              <span className="text-[10px] text-slate-400">{t.columns.length} cols</span>
              {viewTables.length > 1 && (
                <button onClick={() => removeTable(t.table_name)}
                  className="text-slate-300 hover:text-red-400 transition-colors">
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ))}
          {/* Add table dropdown */}
          <div className="relative group">
            <select
              onChange={e => { if (e.target.value) { addTable(e.target.value); e.target.value = '' } }}
              className="w-full px-4 py-2.5 rounded-xl border-2 border-dashed border-slate-200 text-[12px] text-slate-500 bg-white focus:outline-none focus:border-emerald-300 cursor-pointer appearance-none">
              <option value="">+ Add a table…</option>
              {allTables.filter(n => !usedTableNames.includes(n)).map(n => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* Joins */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-[11px] font-bold text-slate-500 uppercase tracking-widest flex items-center gap-1.5">
            <Link2 className="h-3.5 w-3.5" /> Joins
          </h3>
          <button onClick={addJoin}
            className="flex items-center gap-1 text-[10px] text-emerald-600 hover:text-emerald-700 font-semibold">
            <Plus className="h-3 w-3" /> Add Join
          </button>
        </div>
        <div className="space-y-3">
          {joins.length === 0 && (
            <p className="text-[11px] text-slate-400 italic px-1">No joins configured. Click "Add Join" to link tables.</p>
          )}
          {joins.map(j => (
            <div key={j.id} className="p-3 rounded-xl border border-slate-200 bg-white space-y-2">
              <div className="flex items-center gap-2 flex-wrap">
                {/* Join type */}
                <select value={j.joinType} onChange={e => updateJoin(j.id, 'joinType', e.target.value)}
                  className="text-[10px] font-semibold px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 focus:outline-none focus:border-emerald-300">
                  {JOIN_TYPES.map(jt => <option key={jt}>{jt}</option>)}
                </select>
                <span className="text-[10px] text-slate-400">between</span>

                {/* Left table.col */}
                <select value={j.leftTable} onChange={e => updateJoin(j.id, 'leftTable', e.target.value)}
                  className="text-[10px] px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 focus:outline-none focus:border-emerald-300 font-mono">
                  {viewTables.map(t => <option key={t.table_name} value={t.table_name}>{t.table_name}</option>)}
                </select>
                <select value={j.leftCol} onChange={e => updateJoin(j.id, 'leftCol', e.target.value)}
                  className="text-[10px] px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 focus:outline-none focus:border-emerald-300 font-mono">
                  {colsForTable(j.leftTable).map(c => <option key={c.column_name}>{c.column_name}</option>)}
                </select>

                <span className="text-[10px] text-slate-400">=</span>

                {/* Right table.col */}
                <select value={j.rightTable} onChange={e => updateJoin(j.id, 'rightTable', e.target.value)}
                  className="text-[10px] px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 focus:outline-none focus:border-emerald-300 font-mono">
                  {viewTables.map(t => <option key={t.table_name} value={t.table_name}>{t.table_name}</option>)}
                </select>
                <select value={j.rightCol} onChange={e => updateJoin(j.id, 'rightCol', e.target.value)}
                  className="text-[10px] px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 focus:outline-none focus:border-emerald-300 font-mono">
                  {colsForTable(j.rightTable).map(c => <option key={c.column_name}>{c.column_name}</option>)}
                </select>

                <button onClick={() => removeJoin(j.id)} className="ml-auto text-slate-300 hover:text-red-400 transition-colors">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Output Columns */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-[11px] font-bold text-slate-500 uppercase tracking-widest flex items-center gap-1.5">
            <Columns className="h-3.5 w-3.5" /> Output Columns
          </h3>
          <span className="text-[10px] text-slate-400">
            {outputCols.length > 0 ? `${outputCols.length} selected` : 'All columns (SELECT *)'}
          </span>
        </div>
        {viewTables.map(t => (
          <div key={t.table_name} className="mb-3">
            <button onClick={() => setExpandedTable(expandedTable === t.table_name ? null : t.table_name)}
              className="flex items-center gap-2 w-full text-left px-3 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 transition-colors mb-1">
              <Table2 className="h-3 w-3 text-slate-400" />
              <span className="text-[11px] font-mono font-semibold text-slate-600 flex-1">{t.table_name}</span>
              <ChevronDown className="h-3 w-3 text-slate-400"
                style={{ transform: expandedTable === t.table_name ? 'rotate(180deg)' : '', transition: 'transform 0.15s' }} />
            </button>
            {expandedTable === t.table_name && (
              <div className="grid grid-cols-2 gap-1 pl-2">
                {t.columns.map(c => {
                  const isSelected = outputCols.some(oc => oc.table === t.table_name && oc.column === c.column_name)
                  return (
                    <label key={c.column_name}
                      className="flex items-center gap-2 px-2 py-1.5 rounded-lg cursor-pointer hover:bg-slate-50 transition-colors">
                      <input type="checkbox" checked={isSelected}
                        onChange={() => toggleCol(t.table_name, c.column_name)}
                        className="rounded text-emerald-500 accent-emerald-500 w-3.5 h-3.5" />
                      <span className="text-[10px] font-mono text-slate-600 truncate">{c.column_name}</span>
                      <span className="text-[9px] text-slate-400 ml-auto">{c.data_type.slice(0, 6)}</span>
                    </label>
                  )
                })}
              </div>
            )}
          </div>
        ))}
      </section>

      {/* WHERE Conditions */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-[11px] font-bold text-slate-500 uppercase tracking-widest flex items-center gap-1.5">
            <Filter className="h-3.5 w-3.5" /> WHERE Conditions
          </h3>
          <button onClick={addWhere}
            className="flex items-center gap-1 text-[10px] text-emerald-600 hover:text-emerald-700 font-semibold">
            <Plus className="h-3 w-3" /> Add Condition
          </button>
        </div>
        <div className="space-y-2">
          {whereConds.length === 0 && (
            <p className="text-[11px] text-slate-400 italic px-1">No WHERE conditions. View returns all rows.</p>
          )}
          {whereConds.map(w => (
            <div key={w.id} className="flex items-center gap-2 flex-wrap p-2.5 rounded-xl border border-slate-200 bg-white">
              <select value={w.table} onChange={e => updateWhere(w.id, 'table', e.target.value)}
                className="text-[10px] px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 font-mono focus:outline-none focus:border-emerald-300">
                {viewTables.map(t => <option key={t.table_name} value={t.table_name}>{t.table_name}</option>)}
              </select>
              <select value={w.column} onChange={e => updateWhere(w.id, 'column', e.target.value)}
                className="text-[10px] px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 font-mono focus:outline-none focus:border-emerald-300">
                {colsForTable(w.table).map(c => <option key={c.column_name}>{c.column_name}</option>)}
              </select>
              <select value={w.op} onChange={e => updateWhere(w.id, 'op', e.target.value)}
                className="text-[10px] px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 focus:outline-none focus:border-emerald-300 font-semibold">
                {WHERE_OPS.map(op => <option key={op}>{op}</option>)}
              </select>
              {!['IS NULL', 'IS NOT NULL'].includes(w.op) && (
                <input value={w.value} onChange={e => updateWhere(w.id, 'value', e.target.value)}
                  placeholder="value"
                  className="text-[10px] px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 font-mono focus:outline-none focus:border-emerald-300 w-28"
                />
              )}
              <button onClick={() => removeWhere(w.id)}
                className="ml-auto text-slate-300 hover:text-red-400 transition-colors">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}

// ─── ERD Canvas ───────────────────────────────────────────────────────────────

const TABLE_W   = 210
const HEADER_H  = 38
const COL_H     = 26
const PORT_R    = 5

function getPortPos(tableName, colIdx, positions) {
  const pos = positions[tableName] || { x: 30, y: 30 }
  return {
    x: pos.x + TABLE_W,
    y: pos.y + HEADER_H + colIdx * COL_H + COL_H / 2,
  }
}

function getLeftPortPos(tableName, colIdx, positions) {
  const pos = positions[tableName] || { x: 30, y: 30 }
  return {
    x: pos.x,
    y: pos.y + HEADER_H + colIdx * COL_H + COL_H / 2,
  }
}

function ErdCanvas({ availableTables, viewTables, setViewTables, joins, setJoins }) {
  const canvasRef  = useRef<any>(null)
  const [positions, setPositions]   = useState<any>({})
  const [dragging,  setDragging]    = useState<any>(null) // {name, startX, startY, origX, origY}
  const [pending,   setPending]     = useState<any>(null) // {fromTable, fromCol, fromColIdx, curX, curY}
  const [canvasSize, setCanvasSize] = useState({ w: 1200, h: 800 })
  const [addOpen,   setAddOpen]     = useState(false)

  // Auto-layout new tables
  useEffect(() => {
    setPositions(prev => {
      const next = { ...prev }
      viewTables.forEach((t, i) => {
        if (!next[t.table_name]) {
          next[t.table_name] = { x: 30 + i * (TABLE_W + 60), y: 50 }
        }
      })
      return next
    })
  }, [viewTables])

  const handleTableMouseDown = (e, name) => {
    e.preventDefault()
    e.stopPropagation()
    const pos = positions[name] || { x: 0, y: 0 }
    setDragging({ name, startX: e.clientX, startY: e.clientY, origX: pos.x, origY: pos.y })
  }

  const handleCanvasMouseMove = useCallback((e) => {
    if (dragging) {
      const dx = e.clientX - dragging.startX
      const dy = e.clientY - dragging.startY
      setPositions(prev => ({
        ...prev,
        [dragging.name]: { x: Math.max(0, dragging.origX + dx), y: Math.max(0, dragging.origY + dy) },
      }))
    }
    if (pending) {
      const rect = canvasRef.current?.getBoundingClientRect()
      if (rect) setPending(prev => ({ ...prev, curX: e.clientX - rect.left, curY: e.clientY - rect.top }))
    }
  }, [dragging, pending])

  const handleCanvasMouseUp = () => setDragging(null)

  const handlePortClick = (e, tableName, colName, colIdx) => {
    e.stopPropagation()
    if (!pending) {
      const rect = canvasRef.current?.getBoundingClientRect()
      const p = getPortPos(tableName, colIdx, positions)
      setPending({ fromTable: tableName, fromCol: colName, fromColIdx: colIdx, curX: p.x, curY: p.y })
    } else {
      // Complete the join
      if (pending.fromTable !== tableName) {
        const newJoin = {
          id:         Date.now(),
          leftTable:  pending.fromTable,
          leftCol:    pending.fromCol,
          joinType:   'INNER JOIN',
          rightTable: tableName,
          rightCol:   colName,
          fromColIdx: pending.fromColIdx,
          toColIdx:   colIdx,
        }
        setJoins(prev => [...prev, newJoin])
      }
      setPending(null)
    }
  }

  const removeJoin   = (id) => setJoins(prev => prev.filter(j => j.id !== id))
  const removeTable  = (name) => {
    setViewTables(prev => prev.filter(t => t.table_name !== name))
    setJoins(prev => prev.filter(j => j.leftTable !== name && j.rightTable !== name))
  }

  const allTableNames = availableTables.map(t => t.table_name)
  const usedNames     = viewTables.map(t => t.table_name)

  const addTable = (name) => {
    const t = availableTables.find(x => x.table_name === name)
    if (t && !usedNames.includes(name)) {
      setViewTables(prev => [...prev, t])
    }
    setAddOpen(false)
  }

  return (
    <div className="relative flex-1 overflow-hidden"
      style={{ background: 'radial-gradient(circle at 50% 50%, #f0fdf4 0%, #f8fafc 100%)' }}>

      {/* Canvas */}
      <div
        ref={canvasRef}
        className="relative overflow-auto"
        style={{ width: '100%', height: '100%', cursor: dragging ? 'grabbing' : pending ? 'crosshair' : 'default' }}
        onMouseMove={handleCanvasMouseMove}
        onMouseUp={handleCanvasMouseUp}
        onClick={() => { if (pending) setPending(null) }}
      >
        <div style={{ width: canvasSize.w, height: canvasSize.h, position: 'relative' }}>

          {/* SVG overlay for join lines */}
          <svg style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 0 }}>
            <defs>
              <marker id="arrow" viewBox="0 0 8 8" refX="8" refY="4" markerWidth="6" markerHeight="6" orient="auto">
                <path d="M 0 0 L 8 4 L 0 8 z" fill="#8b5cf6" />
              </marker>
            </defs>

            {/* Existing joins */}
            {joins.map((j, idx) => {
              const fromTable = viewTables.find(t => t.table_name === j.leftTable)
              const toTable   = viewTables.find(t => t.table_name === j.rightTable)
              if (!fromTable || !toTable) return null
              const fromIdx = fromTable.columns.findIndex(c => c.column_name === j.leftCol)
              const toIdx   = toTable.columns.findIndex(c => c.column_name === j.rightCol)
              if (fromIdx < 0 || toIdx < 0) return null
              const from = getPortPos(j.leftTable, fromIdx, positions)
              const to   = getLeftPortPos(j.rightTable, toIdx, positions)
              const cx   = (from.x + to.x) / 2
              return (
                <g key={j.id}>
                  <path
                    d={`M ${from.x} ${from.y} C ${cx} ${from.y}, ${cx} ${to.y}, ${to.x} ${to.y}`}
                    stroke="#8b5cf6" strokeWidth={2} fill="none" markerEnd="url(#arrow)"
                    style={{ pointerEvents: 'all', cursor: 'pointer' }}
                    onClick={(e: any) => { e.stopPropagation(); removeJoin(j.id) }}
                    {...({ title: 'Click to remove join' } as any)}
                  />
                  <rect x={cx - 28} y={(from.y + to.y) / 2 - 9} width={56} height={18} rx={5}
                    fill="#8b5cf6" fillOpacity={0.9} style={{ pointerEvents: 'all', cursor: 'pointer' }}
                    onClick={(e: any) => { e.stopPropagation(); removeJoin(j.id) }} />
                  <text x={cx} y={(from.y + to.y) / 2 + 4} textAnchor="middle" fontSize={9}
                    fontFamily="monospace" fontWeight="bold" fill="white" style={{ pointerEvents: 'none' }}>
                    {j.joinType.replace(' JOIN', '')}
                  </text>
                </g>
              )
            })}

            {/* Pending line */}
            {pending && (() => {
              const from = getPortPos(pending.fromTable, pending.fromColIdx, positions)
              return (
                <line x1={from.x} y1={from.y} x2={pending.curX} y2={pending.curY}
                  stroke="#10b981" strokeWidth={2} strokeDasharray="5,4" />
              )
            })()}
          </svg>

          {/* Table cards */}
          {viewTables.map(table => {
            const pos = positions[table.table_name] || { x: 30, y: 30 }
            return (
              <div key={table.table_name}
                style={{
                  position: 'absolute', left: pos.x, top: pos.y,
                  width: TABLE_W, zIndex: 1, userSelect: 'none',
                  boxShadow: '0 4px 20px rgba(0,0,0,0.1)',
                  borderRadius: 12, overflow: 'hidden',
                }}
                className="border border-slate-200 bg-white">
                {/* Header — drag handle */}
                <div
                  className="flex items-center justify-between px-3 py-2 cursor-grab active:cursor-grabbing"
                  style={{ background: 'linear-gradient(135deg,#059669,#0d9488)' }}
                  onMouseDown={e => handleTableMouseDown(e, table.table_name)}>
                  <span className="text-[11px] font-bold text-white font-mono truncate">{table.table_name}</span>
                  <button onClick={e => { e.stopPropagation(); removeTable(table.table_name) }}
                    className="w-4 h-4 rounded flex items-center justify-center text-white/60 hover:text-white hover:bg-white/20 transition-all flex-shrink-0"
                    onMouseDown={e => e.stopPropagation()}>
                    <X className="h-2.5 w-2.5" />
                  </button>
                </div>

                {/* Columns */}
                {table.columns.map((col, ci) => {
                  const fromPending = pending?.fromTable === table.table_name && pending?.fromCol === col.column_name
                  return (
                    <div key={col.column_name}
                      className="flex items-center border-b border-slate-50 hover:bg-slate-50 transition-colors"
                      style={{ height: COL_H, paddingLeft: 8, paddingRight: 4 }}>
                      <span className="text-[10px] text-slate-600 font-mono flex-1 truncate">{col.column_name}</span>
                      <span className="text-[8px] text-slate-400 mr-2">{col.data_type.slice(0, 5)}</span>
                      {/* Port dot */}
                      <button
                        onMouseDown={e => e.stopPropagation()}
                        onClick={e => handlePortClick(e, table.table_name, col.column_name, ci)}
                        style={{
                          width: PORT_R * 2, height: PORT_R * 2,
                          borderRadius: '50%',
                          background: fromPending ? '#10b981' : '#fff',
                          border: `2px solid ${fromPending ? '#10b981' : '#8b5cf6'}`,
                          flexShrink: 0, cursor: 'crosshair', zIndex: 2,
                          transition: 'all 0.15s',
                        }}
                        title="Click to start a join from this column"
                      />
                    </div>
                  )
                })}
              </div>
            )
          })}
        </div>
      </div>

      {/* Add table dropdown */}
      <div className="absolute bottom-4 left-4 z-10">
        {addOpen ? (
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden w-52">
            <div className="px-3 py-2 border-b border-slate-100 flex items-center justify-between">
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Add Table</span>
              <button onClick={() => setAddOpen(false)}>
                <X className="h-3.5 w-3.5 text-slate-400 hover:text-slate-600" />
              </button>
            </div>
            <div className="overflow-y-auto max-h-52">
              {allTableNames.filter(n => !usedNames.includes(n)).map(n => (
                <button key={n} onClick={() => addTable(n)}
                  className="w-full flex items-center gap-2 px-3 py-2 text-[11px] font-mono text-left hover:bg-emerald-50 transition-colors text-slate-700">
                  <Table2 className="h-3 w-3 text-emerald-500 flex-shrink-0" />
                  {n}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <button onClick={() => setAddOpen(true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-[11px] font-bold text-white shadow-lg transition-all hover:scale-105"
            style={{ background: 'linear-gradient(135deg,#059669,#0d9488)' }}>
            <Plus className="h-3.5 w-3.5" /> Add Table
          </button>
        )}
      </div>

      {/* Legend */}
      <div className="absolute top-4 right-4 z-10 bg-white/80 backdrop-blur rounded-lg px-3 py-2 border border-slate-200">
        <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest mb-1">ERD Canvas</p>
        <p className="text-[10px] text-slate-500 flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full border-2 border-violet-500 bg-white flex-shrink-0" />
          Click port to draw join
        </p>
        <p className="text-[10px] text-slate-500 flex items-center gap-1.5 mt-0.5">
          <span className="w-2.5 h-2.5 rounded-md bg-emerald-500 flex-shrink-0" />
          Drag header to move
        </p>
        <p className="text-[10px] text-slate-500 flex items-center gap-1.5 mt-0.5">
          <span className="w-2.5 h-2.5 rounded-md bg-violet-500 flex-shrink-0" />
          Click join to remove
        </p>
      </div>
    </div>
  )
}

// ─── View Editor ──────────────────────────────────────────────────────────────

function ViewEditor({ viewName: editViewName, initialDef, availableTables, onSave, onBack, isSaving }) {
  const isEdit = !!editViewName
  const [name,        setName]        = useState(editViewName || '')
  const [mode,        setMode]        = useState('structured') // 'structured' | 'erd'
  const [viewTables,  setViewTables]  = useState<any[]>([])
  const [joins,       setJoins]       = useState<any[]>([])
  const [outputCols,  setOutputCols]  = useState<any[]>([])
  const [whereConds,  setWhereConds]  = useState<any[]>([])
  const [showSql,     setShowSql]     = useState(false)
  const [rawSql,      setRawSql]      = useState(initialDef || '')
  const [sqlMode,     setSqlMode]     = useState('builder') // 'builder' | 'raw'

  const generatedSql = useMemo(
    () => buildSql(viewTables, joins, outputCols, whereConds),
    [viewTables, joins, outputCols, whereConds]
  )

  const finalSql = sqlMode === 'raw' ? rawSql : generatedSql

  const handleSave = () => {
    if (!isEdit && !name.trim()) { toast.error('Enter a view name'); return }
    const vname = name.trim().startsWith('vw_') ? name.trim() : `vw_${name.trim()}`
    if (!finalSql || finalSql.startsWith('--')) { toast.error('Build or write a valid SQL query'); return }
    onSave(vname, finalSql)
  }

  return (
    <div className="flex flex-col h-full">
      {/* Sub-header */}
      <div className="flex-shrink-0 px-6 py-3 flex items-center gap-3 border-b border-slate-200 bg-white flex-wrap">
        <button onClick={onBack}
          className="flex items-center gap-1.5 text-[12px] font-medium text-slate-500 hover:text-slate-800 transition-colors">
          <ChevronLeft className="h-4 w-4" /> Views
        </button>
        <div className="h-4 w-px bg-slate-200" />
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-lg flex items-center justify-center" style={{ background: '#ede9fe' }}>
            <Eye className="h-3.5 w-3.5 text-violet-600" />
          </div>
          <span className="text-sm font-bold text-slate-800">{isEdit ? editViewName : 'New View'}</span>
        </div>
        <div className="flex-1" />

        {/* SQL mode toggle */}
        <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 text-[10px]">
          {[{ id: 'builder', label: 'Builder' }, { id: 'raw', label: 'Raw SQL' }].map(t => (
            <button key={t.id} onClick={() => { setSqlMode(t.id); if (t.id === 'raw') setRawSql(generatedSql) }}
              className="px-3 py-1 rounded-md font-semibold transition-all"
              style={sqlMode === t.id ? { background: '#fff', color: '#1e293b', boxShadow: '0 1px 3px rgba(0,0,0,0.08)' } : { color: '#64748b' }}>
              {t.label}
            </button>
          ))}
        </div>

        {sqlMode === 'builder' && (
          <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 text-[10px]">
            {[{ id: 'structured', icon: Settings2, label: 'Structured' }, { id: 'erd', icon: GitBranch, label: 'ERD' }].map(t => (
              <button key={t.id} onClick={() => setMode(t.id)}
                className="flex items-center gap-1 px-3 py-1 rounded-md font-semibold transition-all"
                style={mode === t.id ? { background: '#fff', color: '#1e293b', boxShadow: '0 1px 3px rgba(0,0,0,0.08)' } : { color: '#64748b' }}>
                <t.icon className="h-3 w-3" /> {t.label}
              </button>
            ))}
          </div>
        )}

        <button onClick={() => setShowSql(v => !v)}
          className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-all"
          style={showSql
            ? { background: '#1e293b', color: '#a7f3d0' }
            : { background: '#f1f5f9', color: '#64748b' }}>
          <Play className="h-3 w-3" /> SQL
        </button>

        <button onClick={handleSave} disabled={isSaving}
          className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-[12px] font-bold text-white transition-all disabled:opacity-50"
          style={{ background: 'linear-gradient(135deg,#7c3aed,#6d28d9)', boxShadow: '0 2px 8px rgba(109,40,217,0.3)' }}>
          {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {isEdit ? 'Update View' : 'Create View'}
        </button>
      </div>

      {/* View name (create mode) */}
      {!isEdit && (
        <div className="flex-shrink-0 px-6 py-3 border-b border-slate-100 bg-white flex items-center gap-3">
          <label className="text-[11px] font-bold text-slate-500 uppercase tracking-widest whitespace-nowrap">View Name</label>
          <div className="flex items-center gap-2">
            <span className="text-sm font-mono font-semibold text-slate-400">vw_</span>
            <input
              value={name.replace(/^vw_/i, '')}
              onChange={e => setName(e.target.value.toLowerCase().replace(/\s+/g, '_'))}
              placeholder="your_view_name"
              className="px-3 py-1.5 text-sm font-mono rounded-xl border border-slate-200 focus:outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-100 w-64"
            />
          </div>
        </div>
      )}

      {/* Content */}
      <div className="flex flex-col flex-1 min-h-0">
        {sqlMode === 'raw' ? (
          <div className="flex-1 p-6">
            <textarea
              value={rawSql}
              onChange={e => setRawSql(e.target.value)}
              placeholder="SELECT * FROM tb_your_table WHERE ..."
              className="w-full h-full min-h-64 px-4 py-3 text-sm font-mono rounded-xl border border-slate-200 bg-slate-50 focus:outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-100 resize-none"
              style={{ fontFamily: 'monospace' }}
            />
          </div>
        ) : (
          <div className="flex-1 flex flex-col min-h-0">
            {mode === 'structured' ? (
              <StructuredMode
                availableTables={availableTables}
                viewTables={viewTables} setViewTables={setViewTables}
                joins={joins} setJoins={setJoins}
                outputCols={outputCols} setOutputCols={setOutputCols}
                whereConds={whereConds} setWhereConds={setWhereConds}
              />
            ) : (
              <ErdCanvas
                availableTables={availableTables}
                viewTables={viewTables} setViewTables={setViewTables}
                joins={joins} setJoins={setJoins}
              />
            )}
          </div>
        )}

        {/* SQL Preview drawer */}
        {showSql && (
          <div className="flex-shrink-0 border-t border-slate-200 bg-slate-900"
            style={{ maxHeight: '40%', overflow: 'hidden' }}>
            <div className="flex items-center justify-between px-4 py-2 border-b border-slate-700">
              <span className="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-widest">Generated SQL</span>
              <div className="flex items-center gap-2">
                <CopyDdl text={finalSql} />
                <button onClick={() => setShowSql(false)}>
                  <X className="h-3.5 w-3.5 text-slate-400 hover:text-white" />
                </button>
              </div>
            </div>
            <pre className="px-4 py-3 text-[11px] font-mono text-emerald-300 overflow-auto whitespace-pre leading-relaxed"
              style={{ maxHeight: '200px' }}>
              {finalSql}
            </pre>
          </div>
        )}
      </div>
    </div>
  )
}

function CopyDdl({ text }) {
  const [copied, setCopied] = useState(false)
  return (
    <button onClick={() => { navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500) }}
      className="flex items-center gap-1 text-[10px] text-slate-400 hover:text-white transition-colors">
      {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
      {copied ? 'Copied' : 'Copy'}
    </button>
  )
}

// ─── View Card ────────────────────────────────────────────────────────────────

function ViewCard({ view, onClick, onDrop }) {
  return (
    <div className="group bg-white rounded-xl border border-slate-200 hover:border-violet-300 hover:shadow-md transition-all overflow-hidden"
      style={{ borderLeftWidth: 3, borderLeftColor: '#8b5cf6' }}>
      <div className="p-4" onClick={onClick} style={{ cursor: 'pointer' }}>
        <div className="flex items-start justify-between mb-3">
          <div className="w-9 h-9 rounded-lg flex items-center justify-center" style={{ background: '#ede9fe' }}>
            <Eye className="h-4 w-4 text-violet-600" />
          </div>
          <PenSquare className="h-3.5 w-3.5 text-slate-300 group-hover:text-violet-500 transition-colors" />
        </div>
        <p className="font-semibold text-slate-800 text-sm font-mono truncate mb-2">{view.view_name}</p>
        <span className="text-[10px] text-slate-400 flex items-center gap-1">
          <Columns className="h-3 w-3" /> {view.column_count} cols
        </span>
      </div>
      <div className="px-4 py-2 border-t border-slate-100 bg-slate-50/60 flex items-center justify-between">
        <span className="text-[11px] font-medium text-violet-600">Open →</span>
        <button onClick={e => { e.stopPropagation(); onDrop() }}
          className="text-slate-300 hover:text-red-400 transition-colors p-0.5 rounded">
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  )
}

// ─── Main ViewDesigner ────────────────────────────────────────────────────────

export default function ViewDesigner() {
  const qc = useQueryClient()
  const [view,         setView]       = useState('list')
  const [editViewName, setEditVN]     = useState<any>(null)
  const [editDef,      setEditDef]    = useState<any>(null)
  const [search,       setSearch]     = useState('')

  const { data: views = [],           isLoading: viewsLoading }    = useQuery({ queryKey: ['db-designer-views'],  queryFn: dbDesignerApi.listViews })
  const { data: availableTables = [], isLoading: tablesLoading }   = useQuery({ queryKey: ['db-designer-avail'], queryFn: dbDesignerApi.availableTables })

  const createMutation = useMutation({
    mutationFn: ({ vname, sql }: any) => dbDesignerApi.createView({ view_name: vname, sql }),
    onSuccess: (data) => {
      toast.success(`View "${data.view_name}" saved`)
      qc.invalidateQueries({ queryKey: ['db-designer-views'] })
      setView('list')
    },
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Save failed'),
  })

  const dropMutation = useMutation({
    mutationFn: (name: any) => dbDesignerApi.dropView(name),
    onSuccess: (_, name) => {
      toast.success(`View "${name}" dropped`)
      qc.invalidateQueries({ queryKey: ['db-designer-views'] })
    },
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Drop failed'),
  })

  const openEdit = async (v) => {
    try {
      const data = await dbDesignerApi.getView(v.view_name)
      setEditVN(v.view_name)
      setEditDef(data.definition)
      setView('edit')
    } catch {
      toast.error('Could not load view definition')
    }
  }

  const handleSave = (vname, sql) => createMutation.mutate({ vname, sql })

  const filtered = useMemo<any>(() =>
    views.filter(v => !search || v.view_name.toLowerCase().includes(search.toLowerCase())),
    [views, search]
  )

  if (view === 'create' || view === 'edit') {
    return (
      <ViewEditor
        viewName={view === 'edit' ? editViewName : null}
        initialDef={view === 'edit' ? editDef : null}
        availableTables={availableTables}
        onSave={handleSave}
        onBack={() => { setView('list'); setEditVN(null); setEditDef(null) }}
        isSaving={createMutation.isPending}
      />
    )
  }

  return (
    <div className="flex flex-col h-full">
      {/* Toolbar */}
      <div className="flex-shrink-0 px-6 py-4 flex items-center gap-3 border-b border-slate-200 bg-white">
        <div className="flex items-center gap-3 flex-1">
          <div className="w-8 h-8 rounded-xl flex items-center justify-center" style={{ background: '#ede9fe' }}>
            <Eye className="h-4 w-4 text-violet-600" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-800">Views</h2>
            <p className="text-[10px] text-slate-400">
              {views.length} view{views.length !== 1 ? 's' : ''} with <code className="bg-slate-100 px-1 rounded font-mono">vw_</code> prefix
            </p>
          </div>
        </div>
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search views…"
            className="pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 focus:outline-none focus:border-violet-400 focus:ring-1 focus:ring-violet-100 w-48"
          />
        </div>
        <button onClick={() => { setEditVN(null); setEditDef(null); setView('create') }}
          className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-[12px] font-bold text-white"
          style={{ background: 'linear-gradient(135deg,#7c3aed,#6d28d9)', boxShadow: '0 2px 8px rgba(109,40,217,0.3)' }}>
          <Plus className="h-4 w-4" />
          New View
        </button>
      </div>

      {/* View grid */}
      <div className="flex-1 overflow-y-auto p-6">
        {viewsLoading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="h-6 w-6 text-violet-500 animate-spin" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20">
            <div className="w-16 h-16 rounded-2xl flex items-center justify-center mb-4"
              style={{ background: 'linear-gradient(135deg,#ede9fe,#ddd6fe)' }}>
              <Eye className="h-8 w-8 text-violet-400" />
            </div>
            <p className="text-sm font-semibold text-slate-600 mb-1">
              {search ? 'No matching views' : 'No vw_ views yet'}
            </p>
            <p className="text-[12px] text-slate-400">
              {search ? 'Try a different search' : 'Click "New View" to design your first view'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4">
            {filtered.map(v => (
              <ViewCard key={v.view_name} view={v}
                onClick={() => openEdit(v)}
                onDrop={() => {
                  if (window.confirm(`Drop view "${v.view_name}"?`)) dropMutation.mutate(v.view_name)
                }}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
