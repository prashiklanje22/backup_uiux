/**
 * QueryBuilder — Visual SQL builder like Oracle APEX
 *
 * UI flow:
 *   1. Pick FROM table → alias auto-set
 *   2. Table card appears with column checkboxes
 *   3. Check columns → added to SELECT (set alias + aggregate inline)
 *   4. + Add JOIN → pick type / table / alias / ON condition
 *   5. Conditions tab → WHERE rows (column / op / value)
 *   6. Sort tab → ORDER BY rows
 *   7. SQL Preview tab → auto-generated, read-only
 *   8. Run → executes generated SQL → results in InteractiveTable
 */
import React, { useState, useMemo, useEffect, useRef } from 'react'
import { Plus, X, Play, Loader2, ArrowRight, ChevronUp, ChevronDown, ChevronLeft, ChevronRight, PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import InteractiveTable from './InteractiveTable'
import { reportApi } from '../../core/api/reportApi'
import SearchableSelect from '../../components/SearchableSelect'

// ─── Constants ────────────────────────────────────────────────────────────────
const JOIN_TYPES  = ['LEFT JOIN', 'INNER JOIN', 'RIGHT JOIN', 'FULL OUTER JOIN']
const AGGREGATES  = ['', 'SUM', 'COUNT', 'AVG', 'MIN', 'MAX', 'COUNT DISTINCT']
const OPERATORS   = ['=', '!=', '<', '>', '<=', '>=', 'LIKE', 'NOT LIKE', 'IN', 'IS NULL', 'IS NOT NULL']
const CONJUNCTIONS = ['AND', 'OR']

// ─── Sample queries ───────────────────────────────────────────────────────────
const SAMPLES = [
  {
    label: 'Budget Allocation Summary',
    state: {
      from:      'form_budget_allocation',
      fromAlias: 'ba',
      joins: [
        { id: 's1', type: 'LEFT JOIN', table: 'financial_years', alias: 'fy', on: 'ba.financial_year_id = fy.id', onLeft: 'ba.financial_year_id', onRight: 'fy.id' },
        { id: 's2', type: 'LEFT JOIN', table: 'departments',     alias: 'd',  on: 'ba.department_id = d.id',     onLeft: 'ba.department_id',     onRight: 'd.id'  },
        { id: 's3', type: 'LEFT JOIN', table: 'budget_heads',    alias: 'bh', on: 'ba.budget_head_id = bh.id',  onLeft: 'ba.budget_head_id',    onRight: 'bh.id' },
      ],
      columns: [
        { id: 'c1', tableRef: 'fy', col: 'year_code',      alias: 'Financial Year', aggregate: '' },
        { id: 'c2', tableRef: 'd',  col: 'dept_name',      alias: 'Department',     aggregate: '' },
        { id: 'c3', tableRef: 'bh', col: 'head_name',      alias: 'Budget Head',    aggregate: '' },
        { id: 'c4', tableRef: 'ba', col: 'amount',         alias: 'Total Amount',   aggregate: 'SUM' },
        { id: 'c5', tableRef: 'ba', col: 'record_number',  alias: 'No. of Records', aggregate: 'COUNT' },
        { id: 'c6', tableRef: 'ba', col: 'status',         alias: 'Status',         aggregate: '' },
      ],
      conditions: [
        { id: 'w1', col: 'ba.status', op: '=', val: 'APPROVED', conj: 'AND' },
      ],
      orderBy: [
        { id: 'o1', col: 'ba.amount', dir: 'DESC' },
      ],
      limit: 500,
      distinct: false,
    },
  },
  {
    label: 'Department-wise Totals',
    state: {
      from:      'form_budget_allocation',
      fromAlias: 'ba',
      joins: [
        { id: 's1', type: 'LEFT JOIN', table: 'departments', alias: 'd', on: 'ba.department_id = d.id', onLeft: 'ba.department_id', onRight: 'd.id' },
      ],
      columns: [
        { id: 'c1', tableRef: 'd',  col: 'dept_name', alias: 'Department',    aggregate: '' },
        { id: 'c2', tableRef: 'ba', col: 'amount',    alias: 'Total Allocated', aggregate: 'SUM' },
        { id: 'c3', tableRef: 'ba', col: 'amount',    alias: 'Avg Amount',    aggregate: 'AVG' },
        { id: 'c4', tableRef: 'ba', col: 'record_number', alias: 'Count', aggregate: 'COUNT' },
      ],
      conditions: [],
      orderBy: [{ id: 'o1', col: 'ba.amount', dir: 'DESC' }],
      limit: 100,
      distinct: false,
    },
  },
  {
    label: 'Status-wise Count',
    state: {
      from:      'form_budget_allocation',
      fromAlias: 'ba',
      joins: [
        { id: 's1', type: 'LEFT JOIN', table: 'financial_years', alias: 'fy', on: 'ba.financial_year_id = fy.id', onLeft: 'ba.financial_year_id', onRight: 'fy.id' },
      ],
      columns: [
        { id: 'c1', tableRef: 'fy', col: 'year_code',     alias: 'Year',   aggregate: '' },
        { id: 'c2', tableRef: 'ba', col: 'status',        alias: 'Status', aggregate: '' },
        { id: 'c3', tableRef: 'ba', col: 'record_number', alias: 'Count',  aggregate: 'COUNT' },
        { id: 'c4', tableRef: 'ba', col: 'amount',        alias: 'Total',  aggregate: 'SUM' },
      ],
      conditions: [],
      orderBy: [
        { id: 'o1', col: 'fy.year_code', dir: 'DESC' },
        { id: 'o2', col: 'ba.status',    dir: 'ASC' },
      ],
      limit: 200,
      distinct: false,
    },
  },
]

// ─── Helpers ──────────────────────────────────────────────────────────────────
let _seq = 0
const nextId = () => `id${++_seq}`

function autoAlias(tableName) {
  // form_budget_allocation → fba,  departments → d,  financial_years → fy
  const clean = tableName.replace(/^form_/, '')
  const words  = clean.split('_').filter(Boolean)
  return words.length === 1 ? words[0].slice(0, 2) : words.map(w => w[0]).join('')
}

// ─── SQL Parser (SQL → QueryBuilder visual state) ────────────────────────────
// Parses SELECT queries into the same state shape used by the builder.
// Handles aggregates, JOINs, WHERE, ORDER BY, LIMIT, DISTINCT.
// Returns null if the SQL is too complex to represent visually.

/** Split str at top-level characters matching sep (default ','), respecting
 *  parentheses and single/double quotes. */
function splitTopLevel(str, sep = ',') {
  const parts: any[] = []; let depth = 0, q1 = false, q2 = false, cur = ''
  for (const c of str) {
    if (q1) { cur += c; if (c === "'") q1 = false; continue }
    if (q2) { cur += c; if (c === '"') q2 = false; continue }
    if (c === "'") { q1 = true;  cur += c; continue }
    if (c === '"') { q2 = true;  cur += c; continue }
    if (c === '(') { depth++; cur += c; continue }
    if (c === ')') { depth--; cur += c; continue }
    if (depth === 0 && c === sep) { if (cur.trim()) parts.push(cur.trim()); cur = ''; continue }
    cur += c
  }
  if (cur.trim()) parts.push(cur.trim())
  return parts
}

/** Parse one SELECT item into {tableRef, col, alias, aggregate} or null. */
function parseSelectItem(item) {
  // COUNT(DISTINCT alias.col) AS "label"
  const cdM = item.match(/^COUNT\s*\(\s*DISTINCT\s+(\w+)\.(\w+)\s*\)\s*(?:AS\s+"?([^"]*)"?)?$/i)
  if (cdM) return { tableRef: cdM[1], col: cdM[2], alias: cdM[3] || '', aggregate: 'COUNT DISTINCT' }

  // AGG(alias.col) AS "label"
  const aggM = item.match(/^(SUM|COUNT|AVG|MIN|MAX)\s*\(\s*(\w+)\.(\w+)\s*\)\s*(?:AS\s+"?([^"]*)"?)?$/i)
  if (aggM) return { tableRef: aggM[2], col: aggM[3], alias: aggM[4] || '', aggregate: aggM[1].toUpperCase() }

  // alias.col AS "label" | alias.col AS alias | alias.col
  const plainM = item.match(/^(\w+)\.(\w+)(?:\s+AS\s+"?([^"]*)"?)?$/i)
  if (plainM) return { tableRef: plainM[1], col: plainM[2], alias: plainM[3] || '', aggregate: '' }

  return null // complex expression (CASE, subquery…) — skip gracefully
}

/** Split a WHERE string into [{conj, expr}] honouring top-level AND/OR. */
function splitConditions(where) {
  const parts: any[] = []; let cur = '', conj = 'AND'
  // Walk token by token splitting on top-level AND/OR
  const tokens = where.split(/\b(AND|OR)\b/i)
  let isFirst = true
  for (const tok of tokens) {
    if (/^(AND|OR)$/i.test(tok.trim())) {
      if (cur.trim()) { parts.push({ conj, expr: cur.trim() }); cur = '' }
      conj = tok.trim().toUpperCase()
      isFirst = false
    } else {
      cur += tok
    }
  }
  if (cur.trim()) parts.push({ conj: isFirst ? 'AND' : conj, expr: cur.trim() })
  return parts
}

/** Parse one condition expression into {col, op, val} or null. */
function parseCondExpr(expr) {
  const nullM = expr.match(/^(\w+(?:\.\w+)?)\s+(IS\s+NOT\s+NULL|IS\s+NULL)$/i)
  if (nullM) return { col: nullM[1], op: nullM[2].replace(/\s+/g,' ').toUpperCase(), val: '' }

  const strM = expr.match(/^(\w+(?:\.\w+)?)\s*(=|!=|<>|<=|>=|<|>|(?:NOT\s+)?LIKE|ILIKE)\s*'([^']*)'$/i)
  if (strM) return { col: strM[1], op: strM[2].toUpperCase(), val: strM[3] }

  const numM = expr.match(/^(\w+(?:\.\w+)?)\s*(=|!=|<>|<=|>=|<|>)\s*(\d[\d.]*)$/i)
  if (numM) return { col: numM[1], op: numM[2], val: numM[3] }

  return null
}

/** Extract alias.col from an expression that may be wrapped in an aggregate. */
function extractColFromExpr(expr) {
  const aggM = expr.match(/^\w+\s*\(\s*(?:DISTINCT\s+)?(\w+\.\w+)\s*\)$/i)
  if (aggM) return aggM[1]
  if (/^\w+\.\w+$/.test(expr)) return expr
  return null
}

export function parseSQL(sql) {
  if (!sql?.trim()) return null
  const flat = sql.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim()
  if (!/^SELECT\b/i.test(flat)) return null

  // ── Find top-level clause boundaries ──────────────────────────────────
  const clauseStarts: any[] = [] // {kw, pos, klen}
  let depth = 0, q1 = false, q2 = false
  for (let i = 0; i < flat.length; i++) {
    const c = flat[i]
    if (q1) { if (c === "'") q1 = false; continue }
    if (q2) { if (c === '"') q2 = false; continue }
    if (c === "'") { q1 = true; continue }
    if (c === '"') { q2 = true; continue }
    if (c === '(') { depth++; continue }
    if (c === ')') { depth--; continue }
    if (depth === 0) {
      const rest = flat.slice(i)
      const m = rest.match(/^(SELECT|FROM|(?:(?:LEFT|RIGHT|INNER|FULL\s+OUTER)\s+)?JOIN|WHERE|GROUP\s+BY|HAVING|ORDER\s+BY|LIMIT)\b/i)
      if (m) {
        clauseStarts.push({ kw: m[1].replace(/\s+/g,' ').toUpperCase(), pos: i, klen: m[0].length })
        i += m[0].length - 1
      }
    }
  }

  // ── Build clause content map ───────────────────────────────────────────
  const cmap: any = { joins: [] }
  for (let ci = 0; ci < clauseStarts.length; ci++) {
    const { kw, pos, klen } = clauseStarts[ci]
    const end     = ci + 1 < clauseStarts.length ? clauseStarts[ci + 1].pos : flat.length
    const content = flat.slice(pos + klen, end).trim()
    if (kw.endsWith('JOIN')) {
      const type = kw === 'JOIN' ? 'LEFT JOIN' : kw
      cmap.joins.push({ type, content })
    } else {
      cmap[kw] = content
    }
  }

  // ── Assemble state ─────────────────────────────────────────────────────
  const state: any = { from:'', fromAlias:'', joins:[], columns:[], conditions:[], orderBy:[], limit:500, distinct:false }

  // SELECT
  const selRaw = cmap['SELECT'] || ''
  state.distinct = /^DISTINCT\b/i.test(selRaw)
  const selItems = state.distinct ? selRaw.replace(/^DISTINCT\s*/i,'') : selRaw
  splitTopLevel(selItems).forEach(item => {
    const col = parseSelectItem(item.trim())
    if (col) state.columns.push({ id: nextId(), ...col })
  })

  // FROM
  const [ft, fa] = (cmap['FROM'] || '').trim().split(/\s+/)
  state.from      = ft || ''
  state.fromAlias = fa || autoAlias(ft || '')

  // JOINs
  cmap.joins.forEach(j => {
    const onIdx = j.content.search(/\bON\b/i)
    if (onIdx < 0) return
    const [jtable, jalias] = j.content.slice(0, onIdx).trim().split(/\s+/)
    const onStr = j.content.slice(onIdx + 2).trim()
    const onM = onStr.match(/^(\w+)\.(\w+)\s*=\s*(\w+)\.(\w+)/)
    if (!onM) return
    state.joins.push({
      id: nextId(), type: j.type, table: jtable, alias: jalias || jtable,
      on: onStr,
      onLeft:  `${onM[1]}.${onM[2]}`,
      onRight: `${onM[3]}.${onM[4]}`,
    })
  })

  // WHERE
  if (cmap['WHERE']) {
    splitConditions(cmap['WHERE']).forEach(({ conj, expr }) => {
      const c = parseCondExpr(expr)
      if (c) state.conditions.push({ id: nextId(), conj, ...c })
    })
  }

  // ORDER BY
  if (cmap['ORDER BY']) {
    splitTopLevel(cmap['ORDER BY']).forEach(part => {
      const p = part.trim()
      if (p.startsWith('"')) return // quoted column alias — skip
      const m   = p.match(/^(.+?)\s+(ASC|DESC)$/i)
      const rawExpr = m ? m[1].trim() : p
      const dir     = m ? m[2].toUpperCase() : 'ASC'
      const col     = extractColFromExpr(rawExpr)
      if (col) state.orderBy.push({ id: nextId(), col, dir })
    })
  }

  // LIMIT
  if (cmap['LIMIT']) {
    const n = parseInt(cmap['LIMIT'].trim())
    if (!isNaN(n)) state.limit = n
  }

  return state.from ? state : null
}

// ─── SQL Generator ────────────────────────────────────────────────────────────
export function generateSQL({ from, fromAlias, joins, columns, conditions, orderBy, limit, distinct }) {
  if (!from) return '-- Select a table above to start'
  const fa = fromAlias || from
  const lines: any[] = []

  // Categorise columns
  const hasAggregates  = columns.some(c => c.aggregate)
  const aggCols        = columns.filter(c => c.aggregate)
  const nonAggCols     = columns.filter(c => !c.aggregate)

  // Helper: build aggregate expression string
  const aggExpr = (c) => {
    const ref = `${c.tableRef}.${c.col}`
    return c.aggregate === 'COUNT DISTINCT'
      ? `COUNT(DISTINCT ${ref})`
      : `${c.aggregate}(${ref})`
  }

  // SELECT
  if (!columns.length) {
    lines.push(`SELECT${distinct ? ' DISTINCT' : ''}\n  ${fa}.*`)
  } else {
    const selItems = columns.map(c => {
      const ref   = `${c.tableRef}.${c.col}`
      const expr  = c.aggregate ? aggExpr(c) : ref
      const alias = c.alias?.trim()
      return alias ? `  ${expr} AS "${alias}"` : `  ${expr}`
    })
    lines.push(`SELECT${distinct ? ' DISTINCT' : ''}\n${selItems.join(',\n')}`)
  }

  // FROM
  lines.push(fromAlias !== from ? `FROM ${from} ${fromAlias}` : `FROM ${from}`)

  // JOINs
  joins.forEach(j => {
    const tRef  = j.alias ? `${j.table} ${j.alias}` : j.table
    const onStr = j.on?.trim() || '/* set join condition */'
    lines.push(`${j.type} ${tRef} ON ${onStr}`)
  })

  // WHERE
  const activeConds = conditions.filter(c => c.col && c.op)
  activeConds.forEach((c, i) => {
    const prefix = i === 0 ? 'WHERE ' : `  ${c.conj} `
    const noVal  = ['IS NULL', 'IS NOT NULL'].includes(c.op)
    const valStr = noVal ? '' : c.op === 'IN' ? ` (${c.val})` : ` '${c.val}'`
    lines.push(`${prefix}${c.col} ${c.op}${valStr}`)
  })

  // GROUP BY — auto-generated when any aggregate is present
  if (hasAggregates && nonAggCols.length > 0) {
    const groupList = nonAggCols.map(c => `${c.tableRef}.${c.col}`).join(', ')
    lines.push(`GROUP BY ${groupList}`)
  }

  // ORDER BY — if the ordered column is being aggregated, use the aggregate expr
  const activeOrders = orderBy.filter(o => o.col)
  if (activeOrders.length) {
    const ob = activeOrders.map(o => {
      // Find if this col is one of the aggregate columns
      const matchAgg = aggCols.find(c => `${c.tableRef}.${c.col}` === o.col)
      const expr     = matchAgg ? aggExpr(matchAgg) : o.col
      return `${expr} ${o.dir}`
    }).join(', ')
    lines.push(`ORDER BY ${ob}`)
  }

  // LIMIT
  if (limit) lines.push(`LIMIT ${limit}`)

  return lines.join('\n')
}

// ─── TableCard ────────────────────────────────────────────────────────────────
function TableCard({ tableRef, tableName, isMain, schemaCols, selectedCols, onToggle, onUpdateCol, onRemove }) {
  return (
    <div className="flex-shrink-0 w-56 bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden select-none">
      {/* Header */}
      <div className={`px-3 py-2.5 flex items-center justify-between ${isMain ? 'bg-indigo-600' : 'bg-slate-700'}`}>
        <div className="min-w-0 flex-1">
          <p className="text-white text-xs font-bold truncate" title={tableName}>{tableName}</p>
          <p className="text-white/60 text-[10px] font-mono mt-0.5">
            {isMain ? `alias: ${tableRef}` : `alias: ${tableRef}`}
          </p>
        </div>
        {!isMain && (
          <button onClick={onRemove} className="text-white/60 hover:text-white flex-shrink-0 ml-2 transition-colors" title="Remove join">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Column list */}
      <div className="overflow-y-auto divide-y divide-slate-50" style={{ maxHeight: '50vh' }}>
        {(schemaCols || []).map(col => {
          const sel = selectedCols.find(c => c.tableRef === tableRef && c.col === col.name)
          return (
            <div key={col.name} className={`px-2.5 py-2 ${sel ? 'bg-indigo-50' : 'hover:bg-slate-50'} transition-colors`}>
              {/* Toggle row */}
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={!!sel}
                  onChange={() => onToggle(tableRef, col.name)}
                  className="h-3.5 w-3.5 rounded text-indigo-600 flex-shrink-0"
                />
                <span className={`text-xs font-mono flex-1 truncate ${sel ? 'text-indigo-700 font-semibold' : 'text-slate-600'}`}>
                  {col.name}
                </span>
                <span className="text-[9px] text-slate-400 flex-shrink-0 font-mono">
                  {col.type?.split(' ')[0].split('(')[0]}
                </span>
              </label>

              {/* Aggregate + Alias (only when checked) */}
              {sel && (
                <div className="flex gap-1 mt-1.5 pl-5">
                  <select
                    value={sel.aggregate || ''}
                    onChange={e => onUpdateCol(sel.id, 'aggregate', e.target.value)}
                    className="w-20 text-[10px] border border-indigo-200 rounded px-1 py-0.5 bg-white text-slate-600 focus:outline-none focus:border-indigo-400"
                  >
                    {AGGREGATES.map(a => (
                      <option key={a} value={a}>{a || '— none —'}</option>
                    ))}
                  </select>
                  <input
                    value={sel.alias || ''}
                    onChange={e => onUpdateCol(sel.id, 'alias', e.target.value)}
                    placeholder="alias…"
                    className="flex-1 min-w-0 text-[10px] border border-indigo-200 rounded px-1.5 py-0.5 focus:outline-none focus:border-indigo-400"
                  />
                </div>
              )}
            </div>
          )
        })}

        {!(schemaCols?.length) && (
          <p className="px-3 py-3 text-xs text-slate-400 italic">No columns found</p>
        )}
      </div>
    </div>
  )
}

// ─── Auto-detect FK join ──────────────────────────────────────────────────────
function detectJoin(tablesInQuery, joinTable, joinAlias, joinCols) {
  const cleanJoin = joinTable.replace(/^form_/, '')
  // FK patterns to look for in existing tables → join table
  const fkCandidates = [
    cleanJoin + '_id',
    cleanJoin.replace(/s$/, '') + '_id',          // departments → department_id
    cleanJoin.replace(/ies$/, 'y') + '_id',       // categories → category_id
    cleanJoin.replace(/_/g, '') + '_id',
  ]
  for (const t of tablesInQuery) {
    const fk = t.cols.find(c => fkCandidates.includes(c.name))
    if (fk) {
      const pk = joinCols.find(c => c.name === 'id')
      if (pk) return { onLeft: `${t.ref}.${fk.name}`, onRight: `${joinAlias}.id` }
    }
  }
  // Reverse: join table has FK into an existing table
  for (const t of tablesInQuery) {
    const cleanT = t.name.replace(/^form_/, '')
    const reverseCandidates = [cleanT + '_id', cleanT.replace(/s$/, '') + '_id']
    const fk = joinCols.find(c => reverseCandidates.includes(c.name))
    if (fk) {
      const pk = t.cols.find(c => c.name === 'id')
      if (pk) return { onLeft: `${t.ref}.id`, onRight: `${joinAlias}.${fk.name}` }
    }
  }
  return { onLeft: '', onRight: '' }
}

// ─── JoinConnector — visual column picker ─────────────────────────────────────
function JoinConnector({ join, leftCols, leftRef, rightCols, rightRef, onTypeChange, onJoinChange }) {
  const isLinked = join.onLeft && join.onRight
  return (
    <div className="flex-shrink-0 flex flex-col items-center justify-center px-2 gap-1.5"
         style={{ width: '170px' }}>
      {/* Arrow */}
      <div className="flex items-center gap-1">
        <div className="h-px bg-slate-300 w-5" />
        <ArrowRight className={`h-4 w-4 ${isLinked ? 'text-green-500' : 'text-slate-300'}`} />
        <div className="h-px bg-slate-300 w-5" />
      </div>

      {/* JOIN type */}
      <select value={join.type} onChange={e => onTypeChange(e.target.value)}
        className="text-[10px] border border-slate-200 rounded px-1.5 py-0.5 bg-white font-semibold w-full text-center focus:outline-none focus:border-indigo-300">
        {JOIN_TYPES.map(t => <option key={t}>{t}</option>)}
      </select>

      {/* ON: left col = right col */}
      <div className="w-full space-y-1">
        <p className="text-[9px] text-slate-400 text-center font-bold tracking-wide">ON</p>

        {/* Left column */}
        <select value={join.onLeft || ''}
          onChange={e => onJoinChange('onLeft', e.target.value)}
          className={`w-full text-[10px] border rounded px-1.5 py-1 font-mono focus:outline-none bg-white ${
            join.onLeft ? 'border-indigo-300 text-indigo-700' : 'border-slate-200 text-slate-400'
          }`}>
          <option value="">← {leftRef} column</option>
          {leftCols.map(c => (
            <option key={c.name} value={`${leftRef}.${c.name}`}>{leftRef}.{c.name}</option>
          ))}
        </select>

        {/* = */}
        <div className="text-center text-xs font-bold text-slate-400">=</div>

        {/* Right column */}
        <select value={join.onRight || ''}
          onChange={e => onJoinChange('onRight', e.target.value)}
          className={`w-full text-[10px] border rounded px-1.5 py-1 font-mono focus:outline-none bg-white ${
            join.onRight ? 'border-indigo-300 text-indigo-700' : 'border-slate-200 text-slate-400'
          }`}>
          <option value="">→ {rightRef} column</option>
          {rightCols.map(c => (
            <option key={c.name} value={`${rightRef}.${c.name}`}>{rightRef}.{c.name}</option>
          ))}
        </select>

        {/* Linked indicator */}
        {isLinked && (
          <div className="text-[9px] text-green-600 bg-green-50 border border-green-200 rounded px-1.5 py-0.5 text-center font-mono truncate">
            ✓ {join.onLeft} = {join.onRight}
          </div>
        )}
      </div>
    </div>
  )
}

// ─── Add JOIN form — visual column picker ─────────────────────────────────────
function AddJoinForm({ schema, existingTables, tablesInQuery, onAdd, onCancel }) {
  const [type,    setType]    = useState('LEFT JOIN')
  const [table,   setTable]   = useState('')
  const [alias,   setAlias]   = useState('')
  const [onLeft,  setOnLeft]  = useState('')
  const [onRight, setOnRight] = useState('')

  const available  = Object.keys(schema || {}).filter(t => !existingTables.includes(t))
  const leftOpts   = tablesInQuery.flatMap(t => (t.cols || []).map(c => ({ val: `${t.ref}.${c.name}`, label: `${t.ref}.${c.name}` })))
  const rightCols  = table ? (schema[table]?.columns || []) : []
  const effAlias   = alias || (table ? autoAlias(table) : '')

  const handleTablePick = (t) => {
    setTable(t)
    const a = autoAlias(t)
    setAlias(a)
    // Auto-detect FK join
    const joinCols = schema[t]?.columns || []
    const detected = detectJoin(tablesInQuery, t, a, joinCols)
    setOnLeft(detected.onLeft)
    setOnRight(detected.onRight)
  }

  const onStr    = onLeft && onRight ? `${onLeft} = ${onRight}` : ''
  const canAdd   = table && onLeft && onRight

  return (
    <div className="bg-amber-50 border border-amber-200 rounded-xl p-3">
      <div className="flex items-center gap-2 mb-3">
        <span className="text-xs font-bold text-amber-800 uppercase tracking-wide">Add JOIN</span>
        {onStr && <span className="text-[10px] text-green-700 bg-green-100 border border-green-200 rounded px-2 py-0.5 font-mono">✓ {onStr}</span>}
      </div>

      <div className="flex items-end gap-3 flex-wrap">
        {/* Join type */}
        <div>
          <label className="text-[10px] font-semibold text-amber-700 uppercase block mb-1">Type</label>
          <select value={type} onChange={e => setType(e.target.value)}
            className="text-xs border border-amber-300 rounded-lg px-2.5 py-1.5 bg-white focus:outline-none">
            {JOIN_TYPES.map(t => <option key={t}>{t}</option>)}
          </select>
        </div>

        {/* Table */}
        <div>
          <label className="text-[10px] font-semibold text-amber-700 uppercase block mb-1">Table</label>
          <div className="min-w-[180px]">
            <SearchableSelect value={table} onChange={v => handleTablePick(v)} placeholder="— select table —"
              className="text-xs border border-amber-300 rounded-lg px-2.5 py-1.5 bg-white"
              options={[{ value: '', label: '— select table —' }, ...available.map(t => ({ value: t, label: t }))]} />
          </div>
        </div>

        {/* Alias */}
        <div>
          <label className="text-[10px] font-semibold text-amber-700 uppercase block mb-1">Alias</label>
          <input value={alias} onChange={e => setAlias(e.target.value)} placeholder="auto"
            className="text-xs border border-amber-300 rounded-lg px-2.5 py-1.5 bg-white font-mono w-16 focus:outline-none" />
        </div>

        {/* ON condition — visual pickers */}
        <div className="flex items-center gap-1.5">
          <div>
            <label className="text-[10px] font-semibold text-amber-700 uppercase block mb-1">Left column</label>
            <div className="min-w-[160px]">
              <SearchableSelect value={onLeft} onChange={v => setOnLeft(v)} placeholder="← select column"
                className="text-xs border border-amber-300 rounded-lg px-2.5 py-1.5 bg-white font-mono"
                options={[{ value: '', label: '← select column' }, ...leftOpts.map(o => ({ value: o.val, label: o.label }))]} />
            </div>
          </div>

          <span className="text-sm font-bold text-amber-600 mt-4">=</span>

          <div>
            <label className="text-[10px] font-semibold text-amber-700 uppercase block mb-1">Right column ({effAlias || '…'})</label>
            <div className="min-w-[160px]">
              <SearchableSelect value={onRight} onChange={v => setOnRight(v)} disabled={!table} placeholder="→ select column"
                className="text-xs border border-amber-300 rounded-lg px-2.5 py-1.5 bg-white font-mono"
                options={[{ value: '', label: '→ select column' }, ...rightCols.map(c => ({ value: `${effAlias}.${c.name}`, label: `${effAlias}.${c.name}` }))]} />
            </div>
          </div>
        </div>

        {/* Buttons */}
        <div className="flex gap-2 mt-auto">
          <button onClick={() => onAdd({ type, table, alias: effAlias, on: onStr, onLeft, onRight })}
            disabled={!canAdd}
            className="text-xs bg-amber-600 hover:bg-amber-700 text-white px-4 py-1.5 rounded-lg disabled:opacity-40 transition-colors font-semibold">
            Add JOIN
          </button>
          <button onClick={onCancel}
            className="text-xs border border-amber-300 text-amber-700 px-3 py-1.5 rounded-lg hover:bg-amber-100 transition-colors">
            Cancel
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Condition row ────────────────────────────────────────────────────────────
function ConditionRow({ cond, allCols, isFirst, onChange, onRemove }) {
  const noVal = ['IS NULL', 'IS NOT NULL'].includes(cond.op)
  return (
    <div className="flex items-center gap-2 flex-wrap">
      <div className="w-14 text-right">
        {isFirst
          ? <span className="text-xs font-semibold text-slate-400">WHERE</span>
          : (
            <select value={cond.conj} onChange={e => onChange('conj', e.target.value)}
              className="text-xs border border-slate-200 rounded px-1.5 py-1.5 bg-white font-semibold text-indigo-700 w-14">
              {CONJUNCTIONS.map(c => <option key={c}>{c}</option>)}
            </select>
          )
        }
      </div>

      <div className="flex-1 min-w-[140px]">
        <SearchableSelect value={cond.col} onChange={v => onChange('col', v)} placeholder="— column —"
          className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white font-mono w-full"
          options={[{ value: '', label: '— column —' }, ...allCols.map(c => ({ value: c, label: c }))]} />
      </div>

      <select value={cond.op} onChange={e => onChange('op', e.target.value)}
        className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white w-28 focus:outline-none focus:border-indigo-300">
        {OPERATORS.map(o => <option key={o}>{o}</option>)}
      </select>

      {!noVal && (
        <input
          value={cond.val}
          onChange={e => onChange('val', e.target.value)}
          placeholder="value"
          className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 flex-1 min-w-[100px] focus:outline-none focus:border-indigo-300"
        />
      )}

      <button onClick={onRemove} className="text-slate-300 hover:text-red-500 transition-colors flex-shrink-0">
        <X className="h-4 w-4" />
      </button>
    </div>
  )
}

// ─── OrderBy row ──────────────────────────────────────────────────────────────
function OrderByRow({ item, allCols, onChange, onRemove }) {
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 min-w-[140px]">
        <SearchableSelect value={item.col} onChange={v => onChange('col', v)} placeholder="— column —"
          className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white font-mono w-full"
          options={[{ value: '', label: '— column —' }, ...allCols.map(c => ({ value: c, label: c }))]} />
      </div>
      <select value={item.dir} onChange={e => onChange('dir', e.target.value)}
        className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white w-24 focus:outline-none focus:border-indigo-300">
        <option value="ASC">ASC ↑</option>
        <option value="DESC">DESC ↓</option>
      </select>
      <button onClick={onRemove} className="text-slate-300 hover:text-red-500 transition-colors">
        <X className="h-4 w-4" />
      </button>
    </div>
  )
}

// ─── QueryBuilder (main export) ───────────────────────────────────────────────
export default function QueryBuilder({ schema, onSqlChange, colConfig, onColConfigChange, initialSql, reportId, reportName }) {
  // ── Core state ──
  const [from,       setFrom]       = useState('')
  const [fromAlias,  setFromAlias]  = useState('')
  const [joins,      setJoins]      = useState<any[]>([])    // [{id,type,table,alias,on}]
  const [columns,    setColumns]    = useState<any[]>([])    // [{id,tableRef,col,alias,aggregate}]
  const [conditions, setConditions] = useState<any[]>([])   // [{id,col,op,val,conj}]
  const [orderBy,    setOrderBy]    = useState<any[]>([])   // [{id,col,dir}]
  const [limit,      setLimit]      = useState(500)
  const [distinct,   setDistinct]   = useState(false)
  const [parseWarning, setParseWarning] = useState<any>(null) // null | 'partial' | 'failed'

  // ── UI state ──
  const [showJoinForm,      setShowJoinForm]      = useState(false)
  const [showSampleMenu,    setShowSampleMenu]    = useState(false)
  const [activeTab,         setActiveTab]         = useState('conditions')
  const [viewMode,          setViewMode]          = useState('split') // 'build' | 'split' | 'results'
  const [diagramCollapsed,  setDiagramCollapsed]  = useState(false)
  const [sqlCollapsed,      setSqlCollapsed]      = useState(false)
  const [configCollapsed,   setConfigCollapsed]   = useState(false)
  const [result,            setResult]            = useState<any>(null)
  const [runError,          setRunError]          = useState<any>(null)
  const [isRunning,         setIsRunning]         = useState(false)
  const [execMs,            setExecMs]            = useState<any>(null)

  // ── Focus presets ──
  const applyViewMode = (mode) => {
    setViewMode(mode)
    if (mode === 'build') {
      setDiagramCollapsed(false)
      setSqlCollapsed(true)
      setConfigCollapsed(false)
    } else if (mode === 'split') {
      setDiagramCollapsed(false)
      setSqlCollapsed(false)
      setConfigCollapsed(false)
    } else if (mode === 'results') {
      setDiagramCollapsed(true)
      setSqlCollapsed(true)
      setConfigCollapsed(true)
    }
  }

  // ── Generated SQL ──
  const state = { from, fromAlias, joins, columns, conditions, orderBy, limit, distinct }
  const sql   = useMemo<any>(() => generateSQL(state), [from, fromAlias, joins, columns, conditions, orderBy, limit, distinct])

  useEffect(() => { onSqlChange?.(sql) }, [sql])

  // ── Parse initialSql → populate diagram (runs once when prop first arrives) ──
  const initialSqlRef = useRef<any>(null)
  useEffect(() => {
    if (!initialSql || initialSql === initialSqlRef.current) return
    // Only auto-load once per unique SQL string (avoid overwriting user edits on re-renders)
    if (from) return // diagram already has content — don't clobber it
    initialSqlRef.current = initialSql
    const parsed = parseSQL(initialSql)
    if (!parsed) {
      setParseWarning('failed')
      return
    }
    // Apply parsed state
    setFrom(parsed.from)
    setFromAlias(parsed.fromAlias)
    setJoins(parsed.joins)
    setColumns(parsed.columns)
    setConditions(parsed.conditions)
    setOrderBy(parsed.orderBy)
    setLimit(parsed.limit)
    setDistinct(parsed.distinct)
    // Warn if some columns were skipped (complex expressions)
    const origColCount = (initialSql.match(/,/g) || []).length + 1 // rough estimate
    if (parsed.columns.length < Math.max(1, origColCount - 3)) {
      setParseWarning('partial')
    } else {
      setParseWarning(null)
    }
  }, [initialSql])

  // ── Close sample menu on outside click ──
  const sampleMenuRef = useRef<any>(null)
  useEffect(() => {
    if (!showSampleMenu) return
    const handler = (e) => { if (!sampleMenuRef.current?.contains(e.target)) setShowSampleMenu(false) }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [showSampleMenu])

  // ── Tables in query (for diagram + column selector) ──
  const tablesInQuery = useMemo<any>(() => {
    const res: any[] = []
    if (from) {
      res.push({ ref: fromAlias || from, name: from, isMain: true, cols: schema?.[from]?.columns || [] })
    }
    joins.forEach(j => {
      res.push({ ref: j.alias || j.table, name: j.table, isMain: false, cols: schema?.[j.table]?.columns || [], joinId: j.id })
    })
    return res
  }, [from, fromAlias, joins, schema])

  // ── All column expressions for condition/sort pickers ──
  const allColExprs = useMemo(
    () => tablesInQuery.flatMap(t => (t.cols || []).map(c => `${t.ref}.${c.name}`)),
    [tablesInQuery]
  )

  // ── FROM change → reset everything ──
  const handleFromChange = (tbl) => {
    setFrom(tbl); setFromAlias(autoAlias(tbl))
    setJoins([]); setColumns([]); setConditions([]); setOrderBy([])
    setResult(null); setRunError(null); setShowJoinForm(false)
  }

  // ── Load sample preset ──
  const loadSample = (sample) => {
    const s = sample.state
    setFrom(s.from); setFromAlias(s.fromAlias)
    setJoins(s.joins); setColumns(s.columns)
    setConditions(s.conditions); setOrderBy(s.orderBy)
    setLimit(s.limit); setDistinct(s.distinct)
    setResult(null); setRunError(null)
    setShowJoinForm(false); setShowSampleMenu(false)
    setActiveTab('sql') // show SQL preview so user sees what was built
  }

  // ── Column toggle ──
  const toggleColumn = (tableRef, col) => {
    const exists = columns.find(c => c.tableRef === tableRef && c.col === col)
    if (exists) setColumns(cs => cs.filter(c => c.id !== exists.id))
    else        setColumns(cs => [...cs, { id: nextId(), tableRef, col, alias: '', aggregate: '' }])
  }

  const updateColumn = (id, key, val) =>
    setColumns(cs => cs.map(c => c.id === id ? { ...c, [key]: val } : c))

  // ── Join management ──
  const handleAddJoin = ({ type, table, alias, on, onLeft, onRight }) => {
    if (!table) return
    setJoins(js => [...js, { id: nextId(), type, table, alias, on, onLeft: onLeft || '', onRight: onRight || '' }])
    setShowJoinForm(false)
  }
  const removeJoin = (jId) => {
    const j = joins.find(j => j.id === jId)
    if (j) setColumns(cs => cs.filter(c => c.tableRef !== (j.alias || j.table)))
    setJoins(js => js.filter(j => j.id !== jId))
  }
  const updateJoin = (jId, key, val) =>
    setJoins(js => js.map(j => {
      if (j.id !== jId) return j
      const updated = { ...j, [key]: val }
      // Auto-recompute `on` string when column pickers change
      if (key === 'onLeft' || key === 'onRight') {
        const left  = key === 'onLeft'  ? val : j.onLeft
        const right = key === 'onRight' ? val : j.onRight
        updated.on  = left && right ? `${left} = ${right}` : updated.on
      }
      return updated
    }))

  // ── Conditions ──
  const addCondition = () =>
    setConditions(cs => [...cs, { id: nextId(), col: '', op: '=', val: '', conj: 'AND' }])
  const updateCondition = (id, key, val) =>
    setConditions(cs => cs.map(c => c.id === id ? { ...c, [key]: val } : c))
  const removeCondition = (id) => setConditions(cs => cs.filter(c => c.id !== id))

  // ── Order By ──
  const addOrderBy = () => setOrderBy(os => [...os, { id: nextId(), col: '', dir: 'ASC' }])
  const updateOrderBy = (id, key, val) =>
    setOrderBy(os => os.map(o => o.id === id ? { ...o, [key]: val } : o))
  const removeOrderBy = (id) => setOrderBy(os => os.filter(o => o.id !== id))

  // ── Run ──
  const handleRun = async () => {
    if (!from) return
    setIsRunning(true); setRunError(null); setResult(null)
    const t0 = performance.now()
    try {
      const r = await reportApi.preview({ sql, limit: 2000 })
      setResult(r)
      setExecMs(Math.round(performance.now() - t0))
    } catch (e) {
      setRunError(e.response?.data?.detail || 'Query failed')
    } finally {
      setIsRunning(false)
    }
  }

  // SQL tab removed — SQL Preview is now its own collapsible section
  const TABS = [
    { key: 'conditions', label: 'WHERE',    badge: conditions.length },
    { key: 'sort',       label: 'ORDER BY', badge: orderBy.filter(o => o.col).length },
  ]

  return (
    <div className="flex flex-col h-full overflow-hidden bg-white">

      {/* ── Toolbar ──────────────────────────────────────────────── */}
      <div className="flex-shrink-0 px-3 py-2 bg-white border-b border-slate-200 flex items-center gap-2 flex-wrap">
        {/* FROM selector */}
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wide">FROM</span>
          <div className="min-w-[220px]">
            <SearchableSelect
              value={from}
              onChange={v => handleFromChange(v)}
              placeholder="— Select a table —"
              className="text-sm border border-slate-300 rounded-lg px-3 py-1.5 bg-white"
              options={[
                { value: '', label: '— Select a table —' },
                ...Object.entries(schema || {}).map(([t, info]: [string, any]) => ({ value: t, label: info.display || t, hint: t })),
              ]}
            />
          </div>
        </div>

        {/* Alias input */}
        {from && (
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-slate-400">AS</span>
            <input
              value={fromAlias}
              onChange={e => setFromAlias(e.target.value)}
              className="text-xs font-mono border border-slate-200 rounded-lg px-2 py-1.5 w-16 focus:outline-none focus:border-indigo-300"
              placeholder="alias"
            />
          </div>
        )}

        {/* Add JOIN button */}
        {from && (
          <button
            onClick={() => setShowJoinForm(s => !s)}
            className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border transition-colors ${
              showJoinForm
                ? 'bg-amber-50 border-amber-300 text-amber-700'
                : 'border-slate-200 text-slate-600 hover:border-amber-300 hover:text-amber-700'
            }`}
          >
            <Plus className="h-3.5 w-3.5" /> Add JOIN
          </button>
        )}

        {/* Sample queries dropdown */}
        <div className="relative" ref={sampleMenuRef}>
          <button
            onClick={() => setShowSampleMenu(s => !s)}
            className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border transition-colors ${
              showSampleMenu
                ? 'bg-indigo-50 border-indigo-300 text-indigo-700'
                : 'border-slate-200 text-slate-600 hover:border-indigo-300 hover:text-indigo-700'
            }`}
          >
            📋 Load Sample
          </button>
          {showSampleMenu && (
            <div className="absolute top-full left-0 mt-1 z-20 bg-white border border-slate-200 rounded-xl shadow-xl min-w-[220px] overflow-hidden">
              <div className="px-3 py-2 border-b border-slate-100 bg-slate-50">
                <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wide">Sample Queries</p>
              </div>
              {SAMPLES.map((s, i) => (
                <button key={i} onClick={() => loadSample(s)}
                  className="w-full text-left px-4 py-2.5 text-xs text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 transition-colors border-b border-slate-50 last:border-0">
                  <p className="font-semibold">{s.label}</p>
                  <p className="text-slate-400 mt-0.5 font-mono text-[10px]">
                    FROM {s.state.from} · {s.state.joins.length} JOIN{s.state.joins.length !== 1 ? 's' : ''} · {s.state.columns.length} cols
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* ── Focus mode presets ── */}
        <div className="flex items-center bg-slate-100 rounded-lg p-0.5 gap-0.5 ml-2">
          {[
            { mode: 'build',   label: '🔧 Build',   title: 'Focus on query building — diagram fills screen' },
            { mode: 'split',   label: '⚡ Split',    title: 'Balanced view — diagram + results' },
            { mode: 'results', label: '📊 Results',  title: 'Focus on results — collapse all panels' },
          ].map(({ mode, label, title }) => (
            <button
              key={mode}
              onClick={() => applyViewMode(mode)}
              title={title}
              className={`text-xs px-2.5 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap ${
                viewMode === mode
                  ? 'bg-white text-indigo-700 shadow-sm'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Right side: DISTINCT + LIMIT + RUN */}
        <div className="ml-auto flex items-center gap-3">
          <label className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer select-none">
            <input type="checkbox" checked={distinct} onChange={e => setDistinct(e.target.checked)} className="h-3.5 w-3.5 rounded" />
            DISTINCT
          </label>
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-slate-500 font-semibold">LIMIT</span>
            <input
              type="number"
              value={limit}
              onChange={e => setLimit(Number(e.target.value))}
              className="text-xs border border-slate-200 rounded-lg px-2 py-1.5 w-20 focus:outline-none"
              min={1} max={10000} step={100}
            />
          </div>
          <button
            onClick={handleRun}
            disabled={!from || isRunning}
            className="flex items-center gap-1.5 text-sm bg-green-600 hover:bg-green-700 text-white px-4 py-1.5 rounded-lg disabled:opacity-40 transition-colors font-semibold"
          >
            {isRunning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            Run
          </button>
          {execMs !== null && (
            <span className="text-xs text-slate-400">{execMs} ms</span>
          )}
        </div>
      </div>

      {/* ── Add JOIN form (inline, dismissible) ──────────────────── */}
      {showJoinForm && (
        <div className="flex-shrink-0 px-3 py-2 border-b border-amber-200 bg-amber-50">
          <AddJoinForm
            schema={schema}
            existingTables={[from, ...joins.map(j => j.table)]}
            tablesInQuery={tablesInQuery}
            onAdd={handleAddJoin}
            onCancel={() => setShowJoinForm(false)}
          />
        </div>
      )}

      {/* ── MAIN BODY ─────────────────────────────────────────────── */}
      <div className="flex-1 flex flex-col overflow-hidden">

        {/* ── Table diagram (collapsible) ────────────────────────── */}
        {/* ── TABLE DIAGRAM ─────────────────────────────────────── */}
        {/* Section header — always visible */}
        <div className="flex-shrink-0 flex items-center justify-between px-3 py-1.5 bg-indigo-700 border-b border-indigo-800">
          <div className="flex items-center gap-2">
            {diagramCollapsed
              ? <ChevronRight className="h-4 w-4 text-indigo-300" />
              : <ChevronDown  className="h-4 w-4 text-indigo-300" />}
            <span className="text-xs font-bold text-white uppercase tracking-wider">Table Diagram</span>
            {tablesInQuery.length > 0 && (
              <span className="text-indigo-300 text-xs font-mono">
                {tablesInQuery.map(t => t.ref).join(' → ')}
              </span>
            )}
            {columns.length > 0 && (
              <span className="bg-indigo-500 text-white text-[10px] px-2 py-0.5 rounded-full font-bold">
                {columns.length} cols
              </span>
            )}
          </div>
          <button
            onClick={() => setDiagramCollapsed(d => !d)}
            className={`flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-lg border transition-colors ${
              diagramCollapsed
                ? 'bg-white text-indigo-700 border-white hover:bg-indigo-50'
                : 'bg-indigo-600 text-white border-indigo-500 hover:bg-indigo-500'
            }`}
          >
            {diagramCollapsed
              ? <><ChevronDown  className="h-3.5 w-3.5" /> Expand</>
              : <><ChevronUp    className="h-3.5 w-3.5" /> Collapse</>}
          </button>
        </div>

        {/* Parse warning banner */}
        {parseWarning === 'failed' && (
          <div className="flex-shrink-0 flex items-center gap-2 px-3 py-1.5 bg-amber-50 border-b border-amber-200 text-xs text-amber-700">
            <span>⚠️ <strong>SQL too complex to visualise</strong> — CASE expressions, subqueries or CTEs detected.</span>
            <button onClick={() => setParseWarning(null)} className="ml-auto text-amber-500 hover:text-amber-700"><X className="h-3.5 w-3.5" /></button>
          </div>
        )}
        {parseWarning === 'partial' && (
          <div className="flex-shrink-0 flex items-center gap-2 px-3 py-1.5 bg-blue-50 border-b border-blue-200 text-xs text-blue-700">
            <span>ℹ️ Diagram loaded from saved SQL. Some complex column expressions were skipped — check the SELECT list.</span>
            <button onClick={() => setParseWarning(null)} className="ml-auto text-blue-400 hover:text-blue-700"><X className="h-3.5 w-3.5" /></button>
          </div>
        )}

        {/* Diagram content */}
        {!diagramCollapsed && (
          <div
            className={`border-b border-slate-200 overflow-auto bg-slate-50 ${
              viewMode === 'build' ? 'flex-1' : 'flex-shrink-0'
            }`}
            style={viewMode !== 'build' ? { maxHeight: '60vh', minHeight: '140px' } : {}}
          >
            {from ? (
              <div className="flex items-start p-3 gap-0 min-w-max">
                {tablesInQuery.map((t, idx) => (
                  <React.Fragment key={t.ref + idx}>
                    {idx > 0 && (() => {
                      const j      = joins[idx - 1]
                      const leftT  = tablesInQuery[idx - 1]
                      const rightT = tablesInQuery[idx]
                      return (
                        <JoinConnector
                          join={j}
                          leftRef={leftT.ref}
                          leftCols={leftT.cols}
                          rightRef={rightT.ref}
                          rightCols={rightT.cols}
                          onTypeChange={val => updateJoin(j.id, 'type', val)}
                          onJoinChange={(key, val) => updateJoin(j.id, key, val)}
                        />
                      )
                    })()}
                    <TableCard
                      tableRef={t.ref}
                      tableName={t.name}
                      isMain={t.isMain}
                      schemaCols={t.cols}
                      selectedCols={columns}
                      onToggle={toggleColumn}
                      onUpdateCol={updateColumn}
                      onRemove={() => removeJoin(t.joinId)}
                    />
                  </React.Fragment>
                ))}
              </div>
            ) : (
              <div className="h-full flex items-center justify-center gap-3 text-slate-400">
                <span className="text-3xl">🗃️</span>
                <div>
                  <p className="text-sm font-semibold text-slate-500">Select a table to start building</p>
                  <p className="text-xs text-slate-400 mt-0.5">Columns appear as checkboxes — check to add to SELECT</p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── SQL PREVIEW ───────────────────────────────────────── */}
        {/* Section header — always visible */}
        <div className="flex-shrink-0 flex items-center justify-between px-3 py-1.5 bg-slate-800 border-b border-slate-700">
          <div className="flex items-center gap-2">
            {sqlCollapsed
              ? <ChevronRight className="h-4 w-4 text-slate-400" />
              : <ChevronDown  className="h-4 w-4 text-slate-400" />}
            <div className="flex gap-1">
              <div className="w-2 h-2 rounded-full bg-red-500/70 mt-0.5" />
              <div className="w-2 h-2 rounded-full bg-amber-500/70 mt-0.5" />
              <div className="w-2 h-2 rounded-full bg-green-500/70 mt-0.5" />
            </div>
            <span className="text-xs font-bold text-slate-300 uppercase tracking-wider">SQL Preview</span>
            {sqlCollapsed && (
              <code className="text-[10px] text-slate-500 font-mono truncate max-w-xs">
                {sql.split('\n')[0]}…
              </code>
            )}
          </div>
          <button
            onClick={() => setSqlCollapsed(s => !s)}
            className={`flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-lg border transition-colors ${
              sqlCollapsed
                ? 'bg-green-600 text-white border-green-500 hover:bg-green-500'
                : 'bg-slate-700 text-slate-300 border-slate-600 hover:bg-slate-600'
            }`}
          >
            {sqlCollapsed
              ? <><ChevronDown className="h-3.5 w-3.5" /> Show SQL</>
              : <><ChevronUp   className="h-3.5 w-3.5" /> Hide SQL</>}
          </button>
        </div>

        {/* SQL content */}
        {!sqlCollapsed && (
          <div className="flex-shrink-0 bg-slate-950 border-b border-slate-800 overflow-auto" style={{ maxHeight: '130px' }}>
            <pre className="text-green-400 text-[11px] font-mono leading-relaxed whitespace-pre px-4 py-3">{sql}</pre>
          </div>
        )}

        {/* ── Compact config bar (build mode only) ─────────────── */}
        {viewMode === 'build' && (
          <div className="flex-shrink-0 border-t border-slate-200 bg-white">
            <div className="flex items-center gap-4 px-4 py-2 flex-wrap">
              {/* WHERE conditions inline */}
              <div className="flex items-center gap-2 flex-wrap flex-1">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wide whitespace-nowrap">WHERE</span>
                {conditions.map((cond, i) => (
                  <div key={cond.id} className="flex items-center gap-1">
                    {i > 0 && (
                      <select value={cond.conj} onChange={e => updateCondition(cond.id, 'conj', e.target.value)}
                        className="text-[10px] border border-slate-200 rounded px-1 py-0.5 bg-white font-semibold text-indigo-700">
                        <option>AND</option><option>OR</option>
                      </select>
                    )}
                    <div className="w-[130px]">
                      <SearchableSelect value={cond.col} onChange={v => updateCondition(cond.id, 'col', v)} placeholder="— col —"
                        className="text-xs border border-slate-200 rounded px-1.5 py-0.5 bg-white font-mono w-full"
                        options={[{ value: '', label: '— col —' }, ...allColExprs.map(c => ({ value: c, label: c }))]} />
                    </div>
                    <select value={cond.op} onChange={e => updateCondition(cond.id, 'op', e.target.value)}
                      className="text-xs border border-slate-200 rounded px-1 py-0.5 bg-white w-16">
                      {OPERATORS.map(o => <option key={o}>{o}</option>)}
                    </select>
                    {!['IS NULL','IS NOT NULL'].includes(cond.op) && (
                      <input value={cond.val} onChange={e => updateCondition(cond.id, 'val', e.target.value)}
                        placeholder="value" className="text-xs border border-slate-200 rounded px-1.5 py-0.5 w-24" />
                    )}
                    <button onClick={() => removeCondition(cond.id)} className="text-slate-300 hover:text-red-500">
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
                <button onClick={addCondition}
                  className="flex items-center gap-1 text-xs text-indigo-600 hover:text-indigo-800 font-semibold whitespace-nowrap">
                  <Plus className="h-3.5 w-3.5" /> Add
                </button>
              </div>
              {/* ORDER BY inline */}
              <div className="flex items-center gap-2 flex-shrink-0">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wide whitespace-nowrap">ORDER BY</span>
                {orderBy.filter(o => o.col).map(o => (
                  <span key={o.id} className="text-xs bg-slate-100 px-2 py-0.5 rounded font-mono">{o.col} {o.dir}</span>
                ))}
                {!orderBy.length && (
                  <button onClick={addOrderBy} className="flex items-center gap-1 text-xs text-indigo-600 hover:text-indigo-800 font-semibold">
                    <Plus className="h-3.5 w-3.5" /> Add
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ── Bottom: LEFT config + RIGHT results (hidden in build mode) ── */}
        <div className={`flex overflow-hidden ${viewMode === 'build' ? 'hidden' : 'flex-1'}`}>

          {/* LEFT config panel (collapsible) */}
          {configCollapsed ? (
            /* Collapsed config — wider strip, visible labels */
            <div className="flex-shrink-0 w-12 border-r border-slate-200 bg-slate-50 flex flex-col items-center pt-2 pb-3 gap-4">
              {/* Expand button */}
              <button
                onClick={() => setConfigCollapsed(false)}
                title="Expand panel"
                className="flex flex-col items-center gap-1 w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white transition-colors"
              >
                <PanelLeftOpen className="h-4 w-4" />
                <span className="text-[8px] font-bold uppercase tracking-wide">Open</span>
              </button>
              {/* Tab shortcuts */}
              {TABS.map(tab => (
                <button
                  key={tab.key}
                  onClick={() => { setActiveTab(tab.key); setConfigCollapsed(false) }}
                  title={`Open ${tab.label}`}
                  className={`flex flex-col items-center gap-1.5 w-full px-1 transition-colors ${
                    tab.badge > 0 ? 'text-indigo-600' : 'text-slate-400 hover:text-indigo-500'
                  }`}
                >
                  {tab.badge > 0 && (
                    <span className="bg-indigo-600 text-white text-[9px] w-5 h-5 rounded-full flex items-center justify-center font-bold">
                      {tab.badge}
                    </span>
                  )}
                  <span className="text-[9px] font-bold uppercase tracking-wide text-center"
                    style={{ writingMode: 'vertical-rl' }}>
                    {tab.label}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            /* Expanded config panel */
            <div className="flex-shrink-0 flex flex-col border-r border-slate-200 bg-white" style={{ width: '300px' }}>
              {/* Panel header with collapse button */}
              <div className="flex-shrink-0 border-b border-slate-200 flex items-center bg-slate-50">
                <div className="flex flex-1">
                  {TABS.map(tab => (
                    <button key={tab.key} onClick={() => setActiveTab(tab.key)}
                      className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 text-xs font-bold border-b-2 transition-colors ${
                        activeTab === tab.key
                          ? 'border-indigo-600 text-indigo-600 bg-indigo-50'
                          : 'border-transparent text-slate-500 hover:text-slate-700 hover:bg-white'
                      }`}>
                      {tab.label}
                      {tab.badge > 0 && (
                        <span className="bg-indigo-600 text-white text-[9px] w-4 h-4 rounded-full flex items-center justify-center font-bold">
                          {tab.badge}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
                {/* Collapse button — visible */}
                <button
                  onClick={() => setConfigCollapsed(true)}
                  title="Collapse panel"
                  className="flex-shrink-0 flex items-center gap-1 px-2.5 py-2.5 text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 transition-colors border-l border-slate-200"
                >
                  <PanelLeftClose className="h-4 w-4" />
                </button>
              </div>

              {/* Tab content */}
              <div className="flex-1 overflow-y-auto p-3 space-y-2">

                {activeTab === 'conditions' && (
                  <>
                    {conditions.length === 0 && (
                      <p className="text-xs text-slate-400 py-2">No conditions — click below to add filters.</p>
                    )}
                    {conditions.map((cond, i) => (
                      <ConditionRow
                        key={cond.id}
                        cond={cond}
                        allCols={allColExprs}
                        isFirst={i === 0}
                        onChange={(k, v) => updateCondition(cond.id, k, v)}
                        onRemove={() => removeCondition(cond.id)}
                      />
                    ))}
                    <button onClick={addCondition}
                      className="flex items-center gap-1.5 text-xs text-indigo-600 hover:text-indigo-800 font-semibold transition-colors pt-1">
                      <Plus className="h-3.5 w-3.5" /> Add Condition
                    </button>
                  </>
                )}

                {activeTab === 'sort' && (
                  <>
                    {orderBy.length === 0 && (
                      <p className="text-xs text-slate-400 py-2">No sort — click below to add ORDER BY.</p>
                    )}
                    {orderBy.map(item => (
                      <OrderByRow
                        key={item.id}
                        item={item}
                        allCols={allColExprs}
                        onChange={(k, v) => updateOrderBy(item.id, k, v)}
                        onRemove={() => removeOrderBy(item.id)}
                      />
                    ))}
                    <button onClick={addOrderBy}
                      className="flex items-center gap-1.5 text-xs text-indigo-600 hover:text-indigo-800 font-semibold transition-colors pt-1">
                      <Plus className="h-3.5 w-3.5" /> Add Sort
                    </button>
                  </>
                )}

              </div>
            </div>
          )}

          {/* RIGHT: Results (always visible, takes all remaining space) */}
          <div className="flex-1 flex flex-col overflow-hidden bg-white">
            <InteractiveTable
              result={result}
              colConfig={colConfig}
              reportId={reportId}
              onColConfigChange={onColConfigChange}
              reportName={reportName || 'report'}
              isRunning={isRunning}
              error={runError}
            />
          </div>

        </div>
      </div>
    </div>
  )
}
