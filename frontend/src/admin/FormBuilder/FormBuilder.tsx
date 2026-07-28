/**
 * GFP Platform — Visual Form Builder
 *
 * 3-panel layout:
 *   Left  — Section list (manage sections, drag sections to reorder)
 *   Centre — Form canvas (fields grouped in sections, drag to reorder/move)
 *   Right  — Field properties panel (label, help, placeholder, col_span, etc.)
 *
 * Changes are saved individually per field via PUT /admin/tables/{code}/columns/{id}
 * After saving layout changes, user clicks "Regenerate" to apply to generated pages.
 */
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft, Zap, Eye, EyeOff, GripVertical,
  Plus, Trash2, Edit2, Loader2, X,
  ChevronUp, ChevronDown, ChevronRight, Settings2, Layout, Layers, Check, Palette, FileCheck, ListOrdered,
  Sparkles, Save, Code2, ArrowRight, Database,
} from 'lucide-react'
import { Columns, AlignLeft } from 'lucide-react'
import { adminApi } from '../../core/api/adminApi'
import DisplaySqlAiPanel from '../TableDesigner/DisplaySqlAiPanel'
import client from '../../core/api/client'
import FieldRenderer from '../../engines/FieldRenderer'
import FieldConfigPanel from './FieldConfigPanel'

// ─── Status badge ─────────────────────────────────────────────────────────────
const FIELD_TYPE_COLORS = {
  VARCHAR:   'bg-blue-50 text-blue-600',
  TEXT:      'bg-indigo-50 text-indigo-600',
  INTEGER:   'bg-slate-100 text-slate-600',
  NUMERIC:   'bg-green-50 text-green-700',
  DATE:      'bg-amber-50 text-amber-700',
  BOOLEAN:   'bg-pink-50 text-pink-700',
  TIMESTAMP: 'bg-purple-50 text-purple-700',
}

const REF_BADGE = {
  MASTER: 'bg-teal-50 text-teal-600',
  FORM:   'bg-violet-50 text-violet-700',
  STATIC: 'bg-orange-50 text-orange-700',
}

const SECTION_ICON_OPTIONS = [
  { name: 'Users',      label: '👥 People / Members' },
  { name: 'FileText',   label: '📄 Document / File' },
  { name: 'DollarSign', label: '💰 Finance / Budget' },
  { name: 'MapPin',     label: '📍 Location / Address' },
  { name: 'Phone',      label: '📞 Contact / Phone' },
  { name: 'Calendar',   label: '📅 Schedule / Date' },
  { name: 'Briefcase',  label: '💼 Work / Project' },
  { name: 'Settings2',  label: '⚙ Settings / Config' },
  { name: 'Star',       label: '⭐ Priority / Featured' },
  { name: 'Info',       label: 'ℹ Info / Notes' },
  { name: 'CreditCard', label: '💳 Payment / Card' },
  { name: 'Building2',  label: '🏢 Organization' },
]

// ─── Helpers ─────────────────────────────────────────────────────────────────

function buildColConfig(col) {
  return {
    code:             col.column_code,
    label:            col.column_label,
    dataType:         col.data_type,
    refType:          col.ref_type   || null,
    refTarget:        col.ref_target || null,
    refFilter:        col.ref_filter || null,
    staticOptions:    col.static_options || null,
    required:         col.is_required,
    helpText:         col.help_text,
    placeholder:      col.placeholder,
    colSpan:          col.col_span || 2,
    section:          col.section_name || 'Details',
  }
}

// ─── Field card on the canvas ─────────────────────────────────────────────────

function FieldCard({
  col, isSelected, onSelect,
  onMoveUp, onMoveDown, canMoveUp, canMoveDown,
  onMoveToSection, sections, isDragging, isDropTarget, onDragStart, onDragOver, onDrop, onDragEnd,
  onDeleteField,
}) {
  const typeCls  = REF_BADGE[col.ref_type] || FIELD_TYPE_COLORS[col.data_type] || 'bg-slate-100 text-slate-500'
  const spanVal  = col.col_span || 2
  const spanLabel = { 1: '25%', 3: '75%', 4: '100%' }[spanVal]

  return (
    <div
      draggable
      onDragStart={(e) => { e.stopPropagation(); onDragStart(col.id) }}
      onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); onDragOver(col.id) }}
      onDrop={(e) => { e.preventDefault(); e.stopPropagation(); onDrop(col.id) }}
      onDragEnd={onDragEnd}
      onClick={() => onSelect(col)}
      className={`group relative rounded-lg border-2 px-3 py-2.5 cursor-grab active:cursor-grabbing select-none
        transition-[opacity,box-shadow,border-color,background-color] duration-150
        ${spanVal === 1 ? 'col-span-1' : spanVal === 3 ? 'col-span-3' : spanVal === 4 ? 'col-span-4' : 'col-span-2'}
        ${isDragging
          ? 'opacity-30 border-dashed border-indigo-300 bg-indigo-50/30'
          : isDropTarget
          ? 'border-indigo-400 bg-indigo-50 shadow-lg ring-2 ring-indigo-300/60 ring-offset-1 scale-[1.02]'
          : isSelected
          ? 'border-indigo-500 bg-indigo-50 shadow-sm'
          : 'border-slate-200 bg-white hover:border-indigo-300 hover:bg-slate-50'}
      `}
    >
      {/* Drag handle */}
      <div className="absolute left-1.5 top-1/2 -translate-y-1/2 text-slate-300 opacity-0 group-hover:opacity-100 transition-opacity">
        <GripVertical className="h-4 w-4" />
      </div>

      <div className="flex items-center justify-between pl-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="text-sm font-medium text-slate-800 truncate">{col.column_label}</p>
            {col.is_required && <span className="text-red-400 text-xs">*</span>}
            {spanLabel && <span className="text-xs bg-slate-100 text-slate-500 px-1.5 rounded">{spanLabel}</span>}
          </div>
          <div className="flex items-center gap-1.5 mt-0.5">
            <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${typeCls}`}>
              {col.ref_type || col.data_type}
            </span>
            <span className="text-[10px] text-slate-400 font-mono">{col.column_code}</span>
          </div>
        </div>

        {/* Right-side actions: move + delete — visible on hover */}
        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity ml-2">
          <div className="flex flex-col gap-0.5">
            <button type="button" onClick={(e) => { e.stopPropagation(); onMoveUp() }}
              disabled={!canMoveUp} className="p-0.5 text-slate-500 hover:text-indigo-600 disabled:opacity-20">
              <ChevronUp className="h-3 w-3" />
            </button>
            <button type="button" onClick={(e) => { e.stopPropagation(); onMoveDown() }}
              disabled={!canMoveDown} className="p-0.5 text-slate-500 hover:text-indigo-600 disabled:opacity-20">
              <ChevronDown className="h-3 w-3" />
            </button>
          </div>
          {/* Delete field button */}
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onDeleteField(col) }}
            className="p-1 text-slate-300 hover:text-red-500 hover:bg-red-50 rounded transition-colors"
            title="Delete field"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Move to section dropdown */}
      {sections.length > 1 && (
        <div className="hidden group-hover:block absolute right-2 bottom-1">
          <select
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => { if (e.target.value) onMoveToSection(col.id, e.target.value) }}
            className="text-[10px] text-slate-500 bg-transparent border-none outline-none cursor-pointer"
            value=""
            title="Move to section"
          >
            <option value="">Move to…</option>
            {sections.filter(s => s !== col.section_name).map(s => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
      )}
    </div>
  )
}

// ─── Section block on the canvas ─────────────────────────────────────────────

function SectionBlock({
  sectionName, displayName, fields, selectedField, onSelect,
  onMoveField, onMoveToSection, sections, draggingId, dragOverId, onDragStart, onDragOver, onDrop, onDragEnd,
  onRenameSection, onDeleteSection, canDelete, onDeleteField, onSortFields,
}: any) {
  const shownName = displayName || sectionName
  const [renaming, setRenaming] = useState(false)
  const [name, setName] = useState(shownName)
  const [showSort, setShowSort] = useState(false)

  useEffect(() => { setName(displayName || sectionName) }, [sectionName, displayName])

  const handleRename = () => {
    if (name.trim() && name.trim() !== shownName) {
      onRenameSection(sectionName, name.trim())
    }
    setRenaming(false)
  }

  return (
    <div className="mb-5">
      {/* Section header */}
      <div className="flex items-center gap-2 mb-2 group">
        {renaming ? (
          <div className="flex items-center gap-2 flex-1">
            <input
              autoFocus
              value={name}
              onChange={e => setName(e.target.value)}
              onBlur={handleRename}
              onKeyDown={e => { if (e.key === 'Enter') handleRename(); if (e.key === 'Escape') setRenaming(false) }}
              className="text-sm font-semibold border-b border-indigo-400 bg-transparent outline-none text-slate-800 flex-1"
            />
          </div>
        ) : (
          <div className="flex items-center gap-2 flex-1">
            <h3 className="text-sm font-semibold text-slate-700">{shownName}</h3>
            <span className="text-xs text-slate-400">({fields.length} field{fields.length !== 1 ? 's' : ''})</span>
          </div>
        )}
        <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
          {fields.length > 1 && (
            <button
              type="button"
              onClick={() => setShowSort(true)}
              className="p-1 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded"
              title="Sort fields"
            >
              <ListOrdered className="h-3 w-3" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setRenaming(true)}
            className="p-1 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded"
            title="Rename section"
          >
            <Edit2 className="h-3 w-3" />
          </button>
          {canDelete && (
            <button
              type="button"
              onClick={() => onDeleteSection(sectionName)}
              className="p-1 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded"
              title="Delete section (fields move to first section)"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>
      {showSort && (
        <SortFieldsModal
          sectionName={shownName}
          fields={fields}
          onApply={orderedIds => { onSortFields(sectionName, orderedIds); setShowSort(false) }}
          onCancel={() => setShowSort(false)}
        />
      )}

      {/* Fields grid (4-col like the actual form) */}
      <div
        className="grid grid-cols-4 gap-3 min-h-[60px] p-3 rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/50"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); onDrop(`section:${sectionName}`) }}
      >
        {fields.length === 0 ? (
          <div className="col-span-4 text-center text-sm text-slate-300 py-3">
            Drop fields here
          </div>
        ) : (
          fields.map((col, idx) => (
            <FieldCard
              key={col.id}
              col={col}
              isSelected={selectedField?.id === col.id}
              onSelect={onSelect}
              onMoveUp={() => onMoveField(col, idx, -1)}
              onMoveDown={() => onMoveField(col, idx, 1)}
              canMoveUp={idx > 0}
              canMoveDown={idx < fields.length - 1}
              onMoveToSection={onMoveToSection}
              sections={sections}
              isDragging={draggingId === col.id}
              isDropTarget={dragOverId === col.id && draggingId !== col.id}
              onDragStart={onDragStart}
              onDragOver={onDragOver}
              onDrop={onDrop}
              onDragEnd={onDragEnd}
              onDeleteField={onDeleteField}
            />
          ))
        )}
      </div>
    </div>
  )
}

// ─── Steps / Tabs Manager (for WIZARD and TABBED forms) ──────────────────────

function StepsManager({
  formType, columns, tableCode, onColumnsUpdated,
  pendingSteps, onPendingStepsChange,
  pendingSubSections, onPendingSubSectionsChange,
  stepOrder, onStepOrderChange,
}) {
  const [renaming,         setRenaming]         = useState<any>(null)
  const [saving,           setSaving]           = useState(false)
  const [expanded,         setExpanded]         = useState(new Set())
  const [addingStep,       setAddingStep]       = useState(false)
  const [newStepName,      setNewStepName]      = useState('')
  const [addingSubSection, setAddingSubSection] = useState<any>(null)
  const [newSubSecName,    setNewSubSecName]    = useState('')

  const stepsData = useMemo<any>(() => {
    const map = new Map()
    columns.forEach(col => {
      const sn   = col.section_name || ''
      const step = sn.includes('||') ? sn.split('||')[0].trim() : sn.trim()
      const sec  = sn.includes('||') ? sn.split('||').slice(1).join('||').trim() : ''
      if (!step) return
      if (!map.has(step)) map.set(step, { total: 0, secMap: new Map(), unsectioned: 0 })
      const d = map.get(step)
      d.total++
      if (sec) d.secMap.set(sec, (d.secMap.get(sec) || 0) + 1)
      else     d.unsectioned++
    })
    return [...map.entries()].map(([name, d]) => ({
      name, total: d.total, unsectioned: d.unsectioned,
      sections: [...d.secMap.entries()].map(([sn, cnt]) => ({ name: sn, count: cnt })),
    }))
  }, [columns])

  useEffect(() => {
    setExpanded(new Set(stepsData.filter(s => s.sections.length > 0).map(s => s.name)))
  }, []) // eslint-disable-line

  const toggle = name => setExpanded(prev => {
    const n = new Set(prev); n.has(name) ? n.delete(name) : n.add(name); return n
  })

  const addStep = () => {
    const name = newStepName.trim()
    if (!name) return
    if (stepsData.find(s => s.name === name) || pendingSteps.includes(name)) return
    onPendingStepsChange(prev => [...prev, name])
    setNewStepName(''); setAddingStep(false)
  }

  const deletePendingStep = name => onPendingStepsChange(prev => prev.filter(s => s !== name))

  const moveStep = (stepName, dir) => {
    onStepOrderChange(prev => {
      const idx = prev.indexOf(stepName)
      if (idx === -1) return prev
      const next = idx + dir
      if (next < 0 || next >= prev.length) return prev
      const arr = [...prev]
      ;[arr[idx], arr[next]] = [arr[next], arr[idx]]
      return arr
    })
  }

  const addSubSection = (stepName) => {
    const name = newSubSecName.trim()
    if (!name) { setAddingSubSection(null); return }
    const existingSecs = stepsData.find(s => s.name === stepName)?.sections || []
    const pendingSecs  = (pendingSubSections || {})[stepName] || []
    if (!existingSecs.find(s => s.name === name) && !pendingSecs.includes(name)) {
      onPendingSubSectionsChange(prev => ({ ...prev, [stepName]: [...(prev[stepName] || []), name] }))
    }
    setNewSubSecName('')
    setAddingSubSection(null)
  }

  const deletePendingSubSection = (stepName, name) =>
    onPendingSubSectionsChange(prev => ({ ...prev, [stepName]: (prev[stepName] || []).filter(s => s !== name) }))

  const deleteRealStep = async (step) => {
    if (!window.confirm(`Delete step "${step.name}"? The ${step.total} column${step.total !== 1 ? 's' : ''} in this step will have their step assignment cleared.`)) return
    setSaving(true)
    const updatedCols = [...columns]
    const toUpdate = columns.filter(col => {
      const sn = col.section_name || ''
      const s  = sn.includes('||') ? sn.split('||')[0].trim() : sn.trim()
      return s === step.name
    })
    try {
      for (const col of toUpdate) {
        await adminApi.updateColumn(tableCode, col.id, { ...col, section_name: '' })
        const i = updatedCols.findIndex(c => c.id === col.id)
        if (i !== -1) updatedCols[i] = { ...updatedCols[i], section_name: '' }
      }
      onColumnsUpdated([...updatedCols])
    } catch (e) { console.error('Delete step failed', e) }
    setSaving(false)
  }

  const doRename = async () => {
    const newName = renaming?.newName?.trim()
    if (!newName || !renaming) { setRenaming(null); return }
    setSaving(true)
    const updatedCols = [...columns]
    try {
      if (renaming.type === 'step') {
        if (newName === renaming.stepName) { setRenaming(null); setSaving(false); return }
        const toUpdate = columns.filter(col => {
          const sn   = col.section_name || ''
          const step = sn.includes('||') ? sn.split('||')[0].trim() : sn.trim()
          return step === renaming.stepName
        })
        for (const col of toUpdate) {
          const sn    = col.section_name || ''
          const newSN = sn.includes('||') ? `${newName} || ${sn.split('||').slice(1).join('||').trim()}` : newName
          await adminApi.updateColumn(tableCode, col.id, { ...col, section_name: newSN })
          const i = updatedCols.findIndex(c => c.id === col.id)
          if (i !== -1) updatedCols[i] = { ...updatedCols[i], section_name: newSN }
        }
      } else {
        if (newName === renaming.secName) { setRenaming(null); setSaving(false); return }
        const toUpdate = columns.filter(col => {
          const sn   = col.section_name || ''
          const step = sn.includes('||') ? sn.split('||')[0].trim() : sn.trim()
          const sec  = sn.includes('||') ? sn.split('||').slice(1).join('||').trim() : ''
          return step === renaming.stepName && sec === renaming.secName
        })
        for (const col of toUpdate) {
          const sn    = col.section_name || ''
          const step  = sn.split('||')[0].trim()
          const newSN = `${step} || ${newName}`
          await adminApi.updateColumn(tableCode, col.id, { ...col, section_name: newSN })
          const i = updatedCols.findIndex(c => c.id === col.id)
          if (i !== -1) updatedCols[i] = { ...updatedCols[i], section_name: newSN }
        }
      }
      onColumnsUpdated([...updatedCols])
    } catch (e) { console.error('Rename failed', e) }
    setSaving(false)
    setRenaming(null)
  }

  const entityLabel = formType === 'WIZARD' ? 'Wizard Steps' : 'Tabs'
  const entitySing  = formType === 'WIZARD' ? 'step' : 'tab'
  const totalSteps  = stepsData.length + pendingSteps.filter(n => !stepsData.find(s => s.name === n)).length

  const RenameControls = () => (
    <>
      <button onClick={doRename} disabled={saving}
        className="h-5 w-5 flex items-center justify-center bg-indigo-600 text-white rounded hover:bg-indigo-700 disabled:opacity-50">
        {saving ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
      </button>
      <button onClick={() => setRenaming(null)}
        className="h-5 w-5 flex items-center justify-center text-slate-400 hover:text-slate-600 rounded">
        <X className="h-3 w-3" />
      </button>
    </>
  )

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="px-3 py-2.5 border-b border-slate-100 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Layers className="h-3.5 w-3.5 text-indigo-500" />
          <p className="text-xs font-semibold text-slate-600 uppercase tracking-wider">{entityLabel}</p>
          <span className="text-[10px] text-slate-400">({totalSteps})</span>
        </div>
        {addingStep ? (
          <div className="flex items-center gap-1">
            <input autoFocus
              className="border border-indigo-300 rounded px-1.5 py-0.5 text-xs w-24 focus:outline-none focus:border-indigo-500"
              placeholder={`${entitySing} name…`}
              value={newStepName}
              onChange={e => setNewStepName(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') addStep(); if (e.key === 'Escape') { setAddingStep(false); setNewStepName('') } }}
            />
            <button onClick={addStep}
              className="h-5 w-5 flex items-center justify-center bg-indigo-600 text-white rounded hover:bg-indigo-700">
              <Check className="h-3 w-3" />
            </button>
            <button onClick={() => { setAddingStep(false); setNewStepName('') }}
              className="h-5 w-5 flex items-center justify-center text-slate-400 hover:text-slate-600 rounded">
              <X className="h-3 w-3" />
            </button>
          </div>
        ) : (
          <button onClick={() => setAddingStep(true)}
            className="flex items-center gap-1 text-[11px] text-indigo-500 hover:text-indigo-700">
            <Plus className="h-3 w-3" /> Add
          </button>
        )}
      </div>

      {/* Steps list — sorted by stepOrder */}
      <div className="flex-1 overflow-y-auto py-1">
        {(() => {
          // Unified sorted list: real steps + pending steps in stepOrder
          const realNames    = stepsData.map(s => s.name)
          const pendingNames = pendingSteps.filter(n => !realNames.includes(n))
          const allNames     = [...realNames, ...pendingNames]
          const sorted       = stepOrder.length
            ? [...allNames].sort((a, b) => {
                const ai = stepOrder.indexOf(a); const bi = stepOrder.indexOf(b)
                if (ai === -1 && bi === -1) return 0
                if (ai === -1) return 1; if (bi === -1) return -1
                return ai - bi
              })
            : allNames
          return sorted.map((stepName, idx) => {
            const step = stepsData.find(s => s.name === stepName)
            const isPending = !step

            if (isPending) return (
              <div key={stepName} className="flex items-center gap-1 px-2 py-1.5 hover:bg-slate-50 group">
                <span className="w-3 h-3 block flex-shrink-0" />
                <span className="text-xs text-slate-400 italic flex-1 truncate">{stepName}</span>
                <span className="text-[10px] bg-slate-100 text-slate-400 px-1 rounded mr-1">empty</span>
                <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 flex-shrink-0">
                  <button onClick={() => moveStep(stepName, -1)} disabled={idx === 0}
                    className="text-slate-500 hover:text-indigo-600 disabled:opacity-20">
                    <ChevronUp className="h-3 w-3" />
                  </button>
                  <button onClick={() => moveStep(stepName, 1)} disabled={idx === sorted.length - 1}
                    className="text-slate-500 hover:text-indigo-600 disabled:opacity-20">
                    <ChevronDown className="h-3 w-3" />
                  </button>
                  <button onClick={() => onPendingStepsChange(prev => prev.filter(s => s !== stepName))}
                    className="text-slate-300 hover:text-red-500">
                    <X className="h-3 w-3" />
                  </button>
                </div>
              </div>
            )

            const isExp        = expanded.has(step.name)
            const isRenStep    = renaming?.type === 'step' && renaming?.stepName === step.name
            const pendingSecs  = ((pendingSubSections || {})[step.name] || []).filter(n => !step.sections.find(s => s.name === n))
            const hasSecs      = step.sections.length > 0 || pendingSecs.length > 0
            const isAddingSub  = addingSubSection === step.name
            return (
            <div key={step.name}>
              <div className="flex items-center gap-1 px-2 py-1.5 hover:bg-slate-50 group">
                <button onClick={() => toggle(step.name)} className="text-slate-400 flex-shrink-0">
                  {(hasSecs || isAddingSub)
                    ? (isExp ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />)
                    : <span className="w-3 h-3 block" />}
                </button>
                {isRenStep ? (
                  <div className="flex items-center gap-1 flex-1 min-w-0">
                    <input autoFocus className="border-b border-indigo-400 bg-transparent text-xs font-medium text-slate-700 outline-none flex-1 min-w-0"
                      value={renaming.newName}
                      onChange={e => setRenaming(r => ({ ...r, newName: e.target.value }))}
                      onKeyDown={e => { if (e.key === 'Enter') doRename(); if (e.key === 'Escape') setRenaming(null) }} />
                    <RenameControls />
                  </div>
                ) : (
                  <div className="flex items-center justify-between flex-1 min-w-0 gap-1">
                    <button onClick={() => setRenaming({ type: 'step', stepName: step.name, newName: step.name })}
                      className="text-xs font-medium text-slate-700 truncate text-left hover:text-indigo-600 flex-1 min-w-0">
                      {step.name}
                    </button>
                    <div className="flex items-center gap-0.5 flex-shrink-0">
                      <span className="text-[10px] text-slate-400 mr-0.5">{step.total}f</span>
                      {/* Up / Down (always visible, dims at boundary) */}
                      <button title="Move up" onClick={() => moveStep(step.name, -1)} disabled={idx === 0}
                        className="text-slate-500 hover:text-indigo-600 disabled:opacity-20 opacity-0 group-hover:opacity-100">
                        <ChevronUp className="h-3 w-3" />
                      </button>
                      <button title="Move down" onClick={() => moveStep(step.name, 1)} disabled={idx === sorted.length - 1}
                        className="text-slate-500 hover:text-indigo-600 disabled:opacity-20 opacity-0 group-hover:opacity-100">
                        <ChevronDown className="h-3 w-3" />
                      </button>
                      {/* + sub-section button (hover) */}
                      <button
                        title="Add sub-section"
                        onClick={() => { setAddingSubSection(step.name); setNewSubSecName(''); setExpanded(prev => { const n = new Set(prev); n.add(step.name); return n }) }}
                        className="opacity-0 group-hover:opacity-100 text-slate-300 hover:text-indigo-500">
                        <Plus className="h-3 w-3" />
                      </button>
                      <button onClick={() => deleteRealStep(step)} disabled={saving}
                        className="opacity-0 group-hover:opacity-100 text-slate-300 hover:text-red-500 disabled:opacity-30">
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Sub-sections (real + pending) + add input */}
              {(isExp || isAddingSub) && (
                <>
                  {step.sections.map(sec => {
                    const isRenSec = renaming?.type === 'section' && renaming?.stepName === step.name && renaming?.secName === sec.name
                    return (
                      <div key={sec.name} className="flex items-center gap-1 pl-6 pr-2 py-1 hover:bg-slate-50 group">
                        <span className="w-2 h-px bg-slate-200 flex-shrink-0 mr-1" />
                        {isRenSec ? (
                          <div className="flex items-center gap-1 flex-1 min-w-0">
                            <input autoFocus className="border-b border-indigo-400 bg-transparent text-xs text-slate-600 outline-none flex-1 min-w-0"
                              value={renaming.newName}
                              onChange={e => setRenaming(r => ({ ...r, newName: e.target.value }))}
                              onKeyDown={e => { if (e.key === 'Enter') doRename(); if (e.key === 'Escape') setRenaming(null) }} />
                            <RenameControls />
                          </div>
                        ) : (
                          <div className="flex items-center justify-between flex-1 min-w-0">
                            <button onClick={() => setRenaming({ type: 'section', stepName: step.name, secName: sec.name, newName: sec.name })}
                              className="text-xs text-slate-500 truncate hover:text-indigo-600 text-left flex-1 min-w-0">
                              {sec.name}
                            </button>
                            <span className="text-[10px] text-slate-400 flex-shrink-0 ml-1">{sec.count}f</span>
                          </div>
                        )}
                      </div>
                    )
                  })}

                  {/* Pending sub-sections */}
                  {pendingSecs.map(name => (
                    <div key={name} className="flex items-center gap-1 pl-6 pr-2 py-1 hover:bg-slate-50 group">
                      <span className="w-2 h-px bg-slate-200 flex-shrink-0 mr-1" />
                      <span className="text-xs text-slate-400 italic flex-1 truncate">{name}</span>
                      <span className="text-[10px] bg-slate-100 text-slate-400 px-1 rounded mr-0.5">empty</span>
                      <button onClick={() => deletePendingSubSection(step.name, name)}
                        className="opacity-0 group-hover:opacity-100 text-slate-300 hover:text-red-500">
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}

                  {/* Inline add sub-section input */}
                  {isAddingSub ? (
                    <div className="flex items-center gap-1 pl-6 pr-2 py-1">
                      <span className="w-2 h-px bg-indigo-200 flex-shrink-0 mr-1" />
                      <input autoFocus
                        className="border border-indigo-300 rounded px-1.5 py-0.5 text-xs flex-1 min-w-0 focus:outline-none focus:border-indigo-500"
                        placeholder="Sub-section name…"
                        value={newSubSecName}
                        onChange={e => setNewSubSecName(e.target.value)}
                        onKeyDown={e => { if (e.key === 'Enter') addSubSection(step.name); if (e.key === 'Escape') { setAddingSubSection(null); setNewSubSecName('') } }}
                      />
                      <button onClick={() => addSubSection(step.name)}
                        className="h-5 w-5 flex items-center justify-center bg-indigo-600 text-white rounded hover:bg-indigo-700">
                        <Check className="h-3 w-3" />
                      </button>
                      <button onClick={() => { setAddingSubSection(null); setNewSubSecName('') }}
                        className="h-5 w-5 flex items-center justify-center text-slate-400 hover:text-slate-600 rounded">
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => { setAddingSubSection(step.name); setNewSubSecName('') }}
                      className="flex items-center gap-1 pl-7 pr-2 py-0.5 text-[11px] text-slate-400 hover:text-indigo-500 w-full">
                      <Plus className="h-3 w-3" /> Sub-section
                    </button>
                  )}
                </>
              )}
            </div>
            )
          })
        })()}

        {stepsData.length === 0 && pendingSteps.length === 0 && (
          <p className="text-[11px] text-slate-400 px-3 py-3">
            No {entityLabel.toLowerCase()} yet. Click fields on the canvas to assign them to steps via the right panel.
          </p>
        )}
      </div>
    </div>
  )
}

// (FieldProperties replaced by FieldConfigPanel component — see FieldConfigPanel.jsx)
// ─── [removed] ───────────────────────────────────────────────────────────────

function FieldProperties({ col, onSave, isSaving }) {
  const [form, setForm] = useState({
    column_label: col.column_label,
    help_text:    col.help_text    || '',
    placeholder:  col.placeholder  || '',
    col_span:     col.col_span     || 1,
    is_required:  col.is_required,
    show_in_list: col.show_in_list,
    show_in_form: col.show_in_form,
    section_name: col.section_name || 'Details',
    order_index:  col.order_index  || 0,
  })

  // Reset when different field selected
  useEffect(() => {
    setForm({
      column_label: col.column_label,
      help_text:    col.help_text    || '',
      placeholder:  col.placeholder  || '',
      col_span:     col.col_span     || 1,
      is_required:  col.is_required,
      show_in_list: col.show_in_list,
      show_in_form: col.show_in_form,
      section_name: col.section_name || 'Details',
      order_index:  col.order_index  || 0,
    })
  }, [col.id])

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))
  const dirty = JSON.stringify(form) !== JSON.stringify({
    column_label: col.column_label,
    help_text:    col.help_text    || '',
    placeholder:  col.placeholder  || '',
    col_span:     col.col_span     || 1,
    is_required:  col.is_required,
    show_in_list: col.show_in_list,
    show_in_form: col.show_in_form,
    section_name: col.section_name || 'Details',
    order_index:  col.order_index  || 0,
  })

  return (
    <div className="h-full overflow-y-auto">
      <div className="px-4 py-3 border-b border-slate-200 flex items-center gap-2">
        <Settings2 className="h-4 w-4 text-indigo-500" />
        <p className="text-sm font-semibold text-slate-800">Field Properties</p>
      </div>

      <div className="px-4 py-4 space-y-4">
        {/* Field identity (read-only) */}
        <div className="bg-slate-50 rounded-lg p-3 space-y-1">
          <p className="text-xs text-slate-500">Column Code</p>
          <p className="font-mono text-sm text-slate-700">{col.column_code}</p>
          <p className="text-xs text-slate-500 mt-1">Data Type</p>
          <p className="text-sm text-slate-700">{col.ref_type ? `${col.data_type} → ${col.ref_type}:${col.ref_target}` : col.data_type}</p>
        </div>

        {/* Display label */}
        <div>
          <label className="label">Display Label</label>
          <input
            className="input"
            value={form.column_label}
            onChange={e => set('column_label', e.target.value)}
          />
        </div>

        {/* Placeholder */}
        {!['BOOLEAN', 'DATE'].includes(col.data_type) && !col.ref_type && (
          <div>
            <label className="label">Placeholder</label>
            <input
              className="input"
              value={form.placeholder}
              onChange={e => set('placeholder', e.target.value)}
              placeholder="Hint text inside the field…"
            />
          </div>
        )}

        {/* Help text */}
        <div>
          <label className="label">Help Text</label>
          <input
            className="input"
            value={form.help_text}
            onChange={e => set('help_text', e.target.value)}
            placeholder="Shown below the field…"
          />
        </div>

        {/* Column width */}
        <div>
          <label className="label">Field Width</label>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => set('col_span', 1)}
              className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-lg border-2 text-sm transition-all ${
                form.col_span !== 2
                  ? 'border-indigo-500 bg-indigo-50 text-indigo-700 font-medium'
                  : 'border-slate-200 text-slate-600 hover:border-slate-300'
              }`}
            >
              <Columns className="h-4 w-4" />
              Half (50%)
            </button>
            <button
              type="button"
              onClick={() => set('col_span', 2)}
              className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-lg border-2 text-sm transition-all ${
                form.col_span === 2
                  ? 'border-indigo-500 bg-indigo-50 text-indigo-700 font-medium'
                  : 'border-slate-200 text-slate-600 hover:border-slate-300'
              }`}
            >
              <AlignLeft className="h-4 w-4" />
              Full (100%)
            </button>
          </div>
        </div>

        {/* Checkboxes */}
        <div className="space-y-2 pt-1">
          {[
            { key: 'is_required',  label: 'Required field' },
            { key: 'show_in_form', label: 'Show in form' },
            { key: 'show_in_list', label: 'Show in list view' },
          ].map(({ key, label }) => (
            <label key={key} className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={!!form[key]}
                onChange={e => set(key, e.target.checked)}
                className="h-4 w-4 text-indigo-600 rounded border-slate-300"
              />
              <span className="text-sm text-slate-700">{label}</span>
            </label>
          ))}
        </div>

        {/* Save button */}
        {dirty && (
          <button
            onClick={() => onSave(col.id, form)}
            disabled={isSaving}
            className="btn-primary w-full flex items-center justify-center gap-2"
          >
            {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Save Changes
          </button>
        )}
        {!dirty && (
          <p className="text-xs text-slate-400 text-center">No unsaved changes</p>
        )}
      </div>
    </div>
  )
}

// ─── Form Preview panel ───────────────────────────────────────────────────────

function FormPreview({ columns }) {
  const sections = [...new Set(columns.filter(c => c.show_in_form).map(c => c.section_name || 'Details'))]

  return (
    <div className="p-6 overflow-y-auto">
      <div className="max-w-3xl">
        {sections.map((sec: any) => {
          const sFields = columns.filter(c => c.show_in_form && (c.section_name || 'Details') === sec)
          return (
            <div key={sec} className="card p-6 mb-4">
              <h3 className="text-sm font-semibold text-slate-700 mb-4 pb-2 border-b border-slate-100">{sec}</h3>
              <div className="grid grid-cols-4 gap-5">
                {sFields.map(col => {
                  const cfg = buildColConfig(col)
                  return (
                    <div key={col.id} className={
                      (col.col_span || 2) === 1 ? 'col-span-1' :
                      (col.col_span || 2) === 3 ? 'col-span-3' :
                      (col.col_span || 2) === 4 ? 'col-span-4' :
                      'col-span-2'
                    }>
                      <FieldRenderer config={cfg} value={null} onChange={() => {}} disabled={true} {...({ error: null, onFormRefSelected: () => {}, onLovSelect: () => {}, dateMin: undefined, dateMax: undefined, formValues: {} } as any)} />
                    </div>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ─── Main Form Builder ────────────────────────────────────────────────────────

export default function FormBuilder() {
  const { tableCode } = useParams() as any
  const navigate = useNavigate()
  const qc = useQueryClient()

  const [selectedField, setSelectedField] = useState<any>(null)
  const [draggingId, setDraggingId] = useState<any>(null)
  const [dragOverId, setDragOverId] = useState<any>(null)
  const draggingIdRef  = useRef<any>(null)   // ref copy — readable inside functional state updaters
  const dragOverRef    = useRef<any>(null)   // throttle: skip setState when hovering same card
  const dragSnapshotRef = useRef<any>(null)  // snapshot for rollback on cancelled drag
  const [preview, setPreview] = useState(false)
  const [localColumns, setLocalColumns] = useState<any[]>([])
  const [linesLocalColumns, setLinesLocalColumns] = useState<any[]>([])
  const [activeTab, setActiveTab] = useState('HEAD')   // 'HEAD' | 'LINES'
  const [saving, setSaving] = useState<any>(null)  // column id being saved
  const [generating, setGenerating] = useState(false)
  const [needsRegen, setNeedsRegen] = useState(false)
  const [confirmBackendOnly, setConfirmBackendOnly] = useState(false)  // true after any column move/rename
  const [newSectionName, setNewSectionName] = useState('')
  const [showAddSection, setShowAddSection] = useState(false)
  const [extraSections, setExtraSections] = useState<any[]>([])   // empty sections not yet backed by a column
  const [sectionOrder,  setSectionOrder]  = useState<any[]>([])   // explicit section display order (SINGLE forms)
  const [pendingSteps,       setPendingSteps]       = useState<any[]>([])   // wizard steps not yet backed by a column
  const [pendingSubSections, setPendingSubSections] = useState<any>({})   // { stepName: [subSecName, ...] }
  const [stepOrder,          setStepOrder]          = useState<any[]>([])   // explicit step display order

  // Load table metadata
  const { data: tableData, isLoading } = useQuery<any>({
    queryKey: ['admin-table', tableCode],
    queryFn: () => adminApi.getTable(tableCode),
  })

  useEffect(() => {
    if (tableData?.columns) {
      setLocalColumns([...tableData.columns].sort((a, b) => (a.order_index - b.order_index) || (a.id - b.id)))
    }
    if (tableData) {
      setSectionOrder(tableData.section_order || [])
    }
  }, [tableData])

  // HEAD+LINES: collections (line + nested sub-tables + document tabs) → one field-config tab each.
  const isHeadLines    = tableData?.form_type === 'HEAD_LINES'
  const linesTableCode = tableData?.lines_table_code || (tableCode + '_lines')
  const COLLECTION_TABS = (() => {
    const out: any[] = []
    ;((tableData?.child_collections) || []).forEach(ch => {
      if (ch.table) out.push({ code: ch.code || ch.table, tc: ch.table, label: ch.label || ch.table,
        kind: ch.render === 'tab' ? 'Tab' : 'Line grid' })
      ;(ch.sub_tables || []).forEach(st => { if (st.table) out.push({ code: st.code || st.table, tc: st.table,
        label: st.label || st.table, kind: 'Per-line sub-table' }) })
    })
    if (out.length === 0 && isHeadLines) out.push({ code: 'LINES', tc: linesTableCode, label: 'Line Fields', kind: 'Line grid' })
    return out
  })()
  const activeChildTc = (COLLECTION_TABS.find(t => t.code === activeTab) || {}).tc || linesTableCode

  const { data: linesTableData } = useQuery<any>({
    queryKey: ['admin-table', activeChildTc],
    queryFn:  () => adminApi.getTable(activeChildTc),
    enabled:  !!isHeadLines && activeTab !== 'HEAD' && !!activeChildTc,
  })
  useEffect(() => {
    if (linesTableData?.columns) {
      setLinesLocalColumns(
        [...linesTableData.columns]
          .filter(c => c.column_code !== 'head_id')
          .sort((a, b) => (a.order_index - b.order_index) || (a.id - b.id))
      )
    }
  }, [linesTableData])

  // Effective table code + column set for whichever tab is active
  const effectiveTc              = activeTab !== 'HEAD' ? activeChildTc : tableCode
  const effectiveLocalColumns    = activeTab !== 'HEAD' ? linesLocalColumns : localColumns
  const setEffectiveLocalColumns = activeTab !== 'HEAD' ? setLinesLocalColumns : setLocalColumns

  const isWizardLike = tableData?.form_type === 'WIZARD' || tableData?.form_type === 'TABBED'

  // Sections derived from active tab's columns + any user-added empty sections
  // For non-wizard forms, honour sectionOrder from the backend
  const _knownSections = [...new Set([
    ...effectiveLocalColumns.map(c => c.section_name || 'Details'),
    ...extraSections,
  ])]
  const sections = isWizardLike
    ? _knownSections
    : [
        ...sectionOrder.filter(s => _knownSections.includes(s)),
        ..._knownSections.filter(s => !sectionOrder.includes(s)),
      ]

  // Grouped columns per section
  const grouped: any = {}
  sections.forEach(s => { grouped[s] = [] })
  effectiveLocalColumns.forEach(c => {
    const sec = c.section_name || 'Details'
    if (!grouped[sec]) grouped[sec] = []
    grouped[sec].push(c)
  })

  // Derive step names from columns (for stepOrder sync)
  const allColumnStepNames = useMemo<any>(() => {
    if (!isWizardLike) return []
    return [...new Set(effectiveLocalColumns.map(c => {
      const sn = c.section_name || ''
      return sn.includes('||') ? sn.split('||')[0].trim() : sn.trim()
    }).filter(Boolean))]
  }, [isWizardLike, effectiveLocalColumns])

  // Keep stepOrder in sync: preserve existing order, append newly seen steps at the end
  useEffect(() => {
    if (!isWizardLike) return
    const allKnown = [...allColumnStepNames, ...pendingSteps.filter(n => !allColumnStepNames.includes(n))]
    setStepOrder(prev => {
      const kept    = prev.filter(n => allKnown.includes(n))
      const newOnes = allKnown.filter(n => !prev.includes(n))
      return [...kept, ...newOnes]
    })
  }, [allColumnStepNames, pendingSteps, isWizardLike]) // eslint-disable-line

  // For WIZARD/TABBED: group sections by step, sorted by stepOrder
  const wizardGroups = isWizardLike ? (() => {
    const stepsMap = new Map()
    sections.forEach(sec => {
      const hasDelim = sec.includes('||')
      const step = hasDelim ? sec.split('||')[0].trim() : sec
      const sub  = hasDelim ? sec.split('||').slice(1).join('||').trim() : null
      if (!stepsMap.has(step)) stepsMap.set(step, [])
      stepsMap.get(step).push({ fullName: sec, displayName: sub })
    })
    const entries = [...stepsMap.entries()].map(([step, subs]) => ({ step, subs }))
    return entries.sort((a, b) => {
      const ai = stepOrder.indexOf(a.step)
      const bi = stepOrder.indexOf(b.step)
      if (ai === -1 && bi === -1) return 0
      if (ai === -1) return 1
      if (bi === -1) return -1
      return ai - bi
    })
  })() : null

  // ── Save a single field's properties ─────────────────────────────────────
  const handleSaveField = async (colId, updates) => {
    setSaving(colId)
    try {
      const col = effectiveLocalColumns.find(c => c.id === colId)
      // Use the server's response as ground-truth so local state always
      // reflects what was actually persisted (no stale-optimistic-merge risk)
      const saved = await adminApi.updateColumn(effectiveTc, colId, { ...col, ...updates })
      setEffectiveLocalColumns(prev => prev.map(c => c.id === colId ? saved : c))
      if (selectedField?.id === colId) setSelectedField(saved)
      qc.invalidateQueries({ queryKey: ['admin-table', effectiveTc] })
    } catch (e) {
      alert(e.response?.data?.detail || 'Save failed')
    } finally {
      setSaving(null)
    }
  }

  // ── Move field within its section ─────────────────────────────────────────
  // Assign a single global order_index sequence for the given per-section visual order,
  // following the current section display order. Returns the full column list with new
  // order_index. Used by move-up/down and bulk-sort so ordering stays globally consistent.
  const buildGlobalOrder = (targetSection, targetSecFields) => {
    const knownSecs = [...new Set(effectiveLocalColumns.map(c => c.section_name || 'Details'))]
    const secList   = [...sections, ...knownSecs.filter(s => !sections.includes(s))]
    const ordered: any[] = []
    secList.forEach(s => {
      if (s === targetSection) {
        targetSecFields.forEach(f => ordered.push(f))
      } else {
        effectiveLocalColumns
          .filter(c => (c.section_name || 'Details') === s)
          .sort((a, b) => (a.order_index - b.order_index) || (a.id - b.id))
          .forEach(f => ordered.push(f))
      }
    })
    return ordered.map((f, i) => ({ ...f, order_index: (i + 1) * 10 }))
  }

  const _persistReorder = (withOi) => {
    const setter = activeTab !== 'HEAD' ? setLinesLocalColumns : setLocalColumns
    setter(withOi.slice().sort((a, b) => (a.order_index - b.order_index) || (a.id - b.id)))
    const changed = withOi.filter(f => {
      const cur = effectiveLocalColumns.find(x => x.id === f.id)
      return !cur || cur.order_index !== f.order_index
    })
    Promise.all(changed.map(f => adminApi.updateColumn(effectiveTc, f.id, { ...f })))
      .catch(e => alert('Failed to save field order: ' + (e?.response?.data?.detail || e?.message || 'Unknown error')))
    setNeedsRegen(true)
  }

  const handleMoveField = useCallback((col, idx, dir) => {
    const sec = col.section_name || 'Details'
    const secFields = [...grouped[sec]]
    const newIdx = idx + dir
    if (newIdx < 0 || newIdx >= secFields.length) return
    ;[secFields[idx], secFields[newIdx]] = [secFields[newIdx], secFields[idx]]
    _persistReorder(buildGlobalOrder(sec, secFields))
  }, [grouped, effectiveLocalColumns, effectiveTc, activeTab, sections])

  // ── Bulk sort fields in a section by admin-assigned numbers ──────────────
  const handleBulkSort = useCallback((sectionName, orderedIds) => {
    const secFields = orderedIds.map(id => effectiveLocalColumns.find(c => c.id === id)).filter(Boolean)
    _persistReorder(buildGlobalOrder(sectionName, secFields))
  }, [effectiveLocalColumns, effectiveTc, activeTab, sections])

  // ── Move field to another section ─────────────────────────────────────────
  const handleMoveToSection = async (colId, newSection) => {
    const col = effectiveLocalColumns.find(c => c.id === colId)
    if (!col) return
    await handleSaveField(colId, { section_name: newSection })
  }

  // ── Drag and drop ─────────────────────────────────────────────────────────
  const clearDragState = () => {
    setDraggingId(null)
    setDragOverId(null)
    draggingIdRef.current   = null
    dragOverRef.current     = null
    dragSnapshotRef.current = null
  }

  const handleDragStart = (id) => {
    draggingIdRef.current   = id
    dragSnapshotRef.current = effectiveLocalColumns.map(c => ({ ...c }))
    setDraggingId(id)
  }

  const handleDragOver = (id) => {
    // Skip re-render when still hovering the same card (dragover fires on every frame)
    if (dragOverRef.current === id) return
    dragOverRef.current = id
    setDragOverId(id)

    const dragging = draggingIdRef.current
    if (!dragging || dragging === id || typeof id === 'string') return

    // Optimistic visual reorder within the same section — no API call yet
    setEffectiveLocalColumns(prev => {
      const dragCol = prev.find(c => c.id === dragging)
      const overCol = prev.find(c => c.id === id)
      if (!dragCol || !overCol) return prev
      if ((dragCol.section_name || 'Details') !== (overCol.section_name || 'Details')) return prev

      const sec     = dragCol.section_name || 'Details'
      const secCols = prev
        .filter(c => (c.section_name || 'Details') === sec)
        .sort((a, b) => (a.order_index - b.order_index) || (a.id - b.id))

      const fromIdx = secCols.findIndex(c => c.id === dragging)
      const toIdx   = secCols.findIndex(c => c.id === id)
      if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return prev

      const reordered = [...secCols]
      const [moved]   = reordered.splice(fromIdx, 1)
      reordered.splice(toIdx, 0, moved)

      const others = prev.filter(c => (c.section_name || 'Details') !== sec)
      return [...others, ...reordered.map((c, i) => ({ ...c, order_index: i * 10 }))]
        .sort((a, b) => (a.order_index - b.order_index) || (a.id - b.id))
    })
  }

  // Fires after drop OR on cancelled drag (escape / dropped outside)
  const handleDragEnd = () => {
    if (draggingIdRef.current && dragSnapshotRef.current) {
      // draggingIdRef still set means handleDrop never ran — rollback optimistic changes
      setEffectiveLocalColumns(dragSnapshotRef.current)
    }
    clearDragState()
  }

  // Persist a single global order_index sequence across the whole form, following the
  // current section display order and each section's current visual order. Keeps section
  // order + within-section order stable so deleting a field never reshuffles arrangement.
  const persistGlobalOrder = async () => {
    const bySection: any = {}
    effectiveLocalColumns.forEach(c => {
      const s = c.section_name || 'Details'
      ;(bySection[s] = bySection[s] || []).push(c)
    })
    Object.values(bySection).forEach((arr: any) =>
      arr.sort((a, b) => (a.order_index - b.order_index) || (a.id - b.id))
    )
    const secList = [...sections, ...Object.keys(bySection).filter(s => !sections.includes(s))]
    const ordered: any[] = []
    secList.forEach(s => (bySection[s] || []).forEach(c => ordered.push(c)))

    const changed: any[] = []
    ordered.forEach((c, i) => {
      const oi = (i + 1) * 10
      if (c.order_index !== oi) changed.push({ c, oi })
    })
    if (changed.length) {
      await Promise.all(
        changed.map(({ c, oi }) => adminApi.updateColumn(effectiveTc, c.id, { ...c, order_index: oi }))
      )
    }
    qc.invalidateQueries({ queryKey: ['admin-table', effectiveTc] })
    setNeedsRegen(true)
  }

  const handleDrop = async (targetId) => {
    const dragging = draggingIdRef.current
    if (!dragging) { clearDragState(); return }

    // Clear ref immediately so handleDragEnd (which fires next) skips rollback
    draggingIdRef.current = null

    // Section placeholder
    if (typeof targetId === 'string' && targetId.startsWith('section:')) {
      const newSection = targetId.replace('section:', '')
      await handleMoveToSection(dragging, newSection)
      clearDragState()
      return
    }

    if (dragging === targetId) { clearDragState(); return }

    const dragCol = effectiveLocalColumns.find(c => c.id === dragging)
    const dropCol = effectiveLocalColumns.find(c => c.id === targetId)
    if (!dragCol || !dropCol) { clearDragState(); return }

    if (dragCol.section_name !== dropCol.section_name) {
      // Cross-section move
      await handleSaveField(dragging, { section_name: dropCol.section_name || 'Details' })
    } else {
      // Same section reorder — persist a GLOBAL renumber (section-by-section in display
      // order) so section order + within-section order stay stable and never reshuffle
      // when a field is later deleted. Per-section 0-based scales collide across sections.
      setSaving(dragging)
      try {
        await persistGlobalOrder()
      } catch (e) {
        alert('Failed to save field order: ' + (e?.response?.data?.detail || e?.message || 'Unknown'))
        if (dragSnapshotRef.current) setEffectiveLocalColumns(dragSnapshotRef.current)
        qc.invalidateQueries({ queryKey: ['admin-table', effectiveTc] })
      } finally {
        setSaving(null)
      }
    }
    clearDragState()
  }

  // ── Section management ────────────────────────────────────────────────────
  const [sectionDeleteModal, setSectionDeleteModal] = useState<any>(null) // { sectionName, fields }

  const handleRenameSection = async (oldName, newName) => {
    const colsInSection = effectiveLocalColumns.filter(c => (c.section_name || 'Details') === oldName)
    for (const col of colsInSection) {
      await adminApi.updateColumn(effectiveTc, col.id, { ...col, section_name: newName })
    }
    setEffectiveLocalColumns(prev => prev.map(c =>
      (c.section_name || 'Details') === oldName ? { ...c, section_name: newName } : c
    ))
    setExtraSections(prev => prev.map(s => s === oldName ? newName : s))
    const nextOrder = sections.map(s => s === oldName ? newName : s)
    setSectionOrder(nextOrder)
    try { await client.put(`/admin/tables/${tableCode}/section-order`, { section_order: nextOrder }) } catch {}
    qc.invalidateQueries({ queryKey: ['admin-table', effectiveTc] })
  }

  // Open the delete modal instead of deleting immediately
  const handleDeleteSection = (sectionName) => {
    const fields = effectiveLocalColumns.filter(c => (c.section_name || 'Details') === sectionName)
    setSectionDeleteModal({ sectionName, fields })
  }

  // Delete section only — move its fields to targetSection
  const handleConfirmDeleteSection = async (sectionName, targetSection) => {
    const colsInSection = effectiveLocalColumns.filter(c => (c.section_name || 'Details') === sectionName)
    for (const col of colsInSection) {
      await adminApi.updateColumn(effectiveTc, col.id, { ...col, section_name: targetSection })
    }
    setEffectiveLocalColumns(prev => prev.map(c =>
      (c.section_name || 'Details') === sectionName ? { ...c, section_name: targetSection } : c
    ))
    setExtraSections(prev => prev.filter(s => s !== sectionName))
    const nextOrder = sections.filter(s => s !== sectionName)
    setSectionOrder(nextOrder)
    try { await client.put(`/admin/tables/${tableCode}/section-order`, { section_order: nextOrder }) } catch {}
    setSectionDeleteModal(null)
    qc.invalidateQueries({ queryKey: ['admin-table', effectiveTc] })
  }

  // Delete section AND all its fields from DB
  const handleDeleteSectionWithFields = async (sectionName) => {
    const colsInSection = effectiveLocalColumns.filter(c => (c.section_name || 'Details') === sectionName)
    for (const col of colsInSection) {
      await adminApi.deleteColumn(effectiveTc, col.id)
    }
    setEffectiveLocalColumns(prev => prev.filter(c => (c.section_name || 'Details') !== sectionName))
    if (selectedField && (selectedField.section_name || 'Details') === sectionName) setSelectedField(null)
    setExtraSections(prev => prev.filter(s => s !== sectionName))
    const nextOrder = sections.filter(s => s !== sectionName)
    setSectionOrder(nextOrder)
    try { await client.put(`/admin/tables/${tableCode}/section-order`, { section_order: nextOrder }) } catch {}
    setSectionDeleteModal(null)
    qc.invalidateQueries({ queryKey: ['admin-table', effectiveTc] })
  }

  // ── Field management ──────────────────────────────────────────────────────
  const handleDeleteField = async (col) => {
    if (!window.confirm(`Delete field "${col.column_label}" (${col.column_code})? This cannot be undone.`)) return
    await adminApi.deleteColumn(effectiveTc, col.id)
    setEffectiveLocalColumns(prev => prev.filter(c => c.id !== col.id))
    if (selectedField?.id === col.id) setSelectedField(null)
    qc.invalidateQueries({ queryKey: ['admin-table', effectiveTc] })
  }

  const handleAddSection = () => {
    const name = newSectionName.trim()
    if (!name || sections.includes(name)) return
    setExtraSections(prev => [...prev, name])
    setSectionOrder(prev => [...prev, name])
    setNewSectionName('')
    setShowAddSection(false)
  }

  const handleMoveSectionUp = async (sec) => {
    const cur = sections
    const i = cur.indexOf(sec)
    if (i <= 0) return
    const next = [...cur]
    ;[next[i - 1], next[i]] = [next[i], next[i - 1]]
    setSectionOrder(next)
    setNeedsRegen(true)
    try { await client.put(`/admin/tables/${tableCode}/section-order`, { section_order: next }) } catch {}
  }

  const handleMoveSectionDown = async (sec) => {
    const cur = sections
    const i = cur.indexOf(sec)
    if (i === -1 || i >= cur.length - 1) return
    const next = [...cur]
    ;[next[i], next[i + 1]] = [next[i + 1], next[i]]
    setSectionOrder(next)
    setNeedsRegen(true)
    try { await client.put(`/admin/tables/${tableCode}/section-order`, { section_order: next }) } catch {}
  }

  // ── Backend-only toggle ───────────────────────────────────────────────────
  const handleToggleBackendOnly = () => setConfirmBackendOnly(true)

  const doToggleBackendOnly = async () => {
    const next = !tableData?.is_backend_only
    setConfirmBackendOnly(false)
    try {
      await client.patch(`/admin/tables/${tableCode}/backend-only`, { is_backend_only: next })
      qc.invalidateQueries({ queryKey: ['admin-table', tableCode] })
    } catch (e) {
      const detail = e.response?.data?.detail
      const status = e.response?.status
      const msg = typeof detail === 'string' ? detail : (e.message || 'Update failed')
      console.error('backend-only toggle failed', status, e.response?.data)
      alert(`Update failed (${status || 'network error'}): ${msg}`)
    }
  }

  // ── Display SQL panel ────────────────────────────────────────────────────
  const [showDisplaySql,   setShowDisplaySql]   = useState(false)
  const [displaySqlValue,  setDisplaySqlValue]  = useState('')
  const [displaySqlMapping, setDisplaySqlMapping] = useState<any>({})   // { sql_output_column: field_code }
  const [displaySqlSaving, setDisplaySqlSaving] = useState(false)
  const [detectedCols,     setDetectedCols]     = useState<any>(null)   // columns resolved from DB (handles SELECT *)
  const [detecting,        setDetecting]        = useState(false)
  const [detectError,      setDetectError]      = useState('')
  const [showSqlHelp,      setShowSqlHelp]      = useState(false)   // collapse the "How it works" reference

  // Sync local SQL value + mapping when table data loads or panel opens
  useEffect(() => {
    if (showDisplaySql) {
      setDisplaySqlValue(tableData?.display_sql || '')
      setDisplaySqlMapping(tableData?.display_sql_mapping || {})
      setDetectedCols(null)
      setDetectError('')
    }
  }, [showDisplaySql, tableData?.display_sql, tableData?.display_sql_mapping])

  // Ask the DB for the real output columns — resolves SELECT *, expressions, aliases
  const handleDetectColumns = async () => {
    setDetecting(true); setDetectError('')
    try {
      const r = await adminApi.detectDisplaySqlColumns(tableCode, displaySqlValue)
      setDetectedCols(r.columns || [])
    } catch (e) {
      setDetectError(e.response?.data?.detail || 'Could not read columns')
      setDetectedCols(null)
    } finally {
      setDetecting(false)
    }
  }

  // Parse the output column names/aliases from the SELECT list
  const parsedSqlColumns = useMemo<any>(() => {
    const sql = displaySqlValue || ''
    const m = sql.match(/^\s*SELECT\s+([\s\S]+?)\s+FROM\s+/i)
    if (!m) return []
    const parts: any[] = []
    let depth = 0, cur = ''
    for (const ch of m[1]) {
      if (ch === '(') depth++
      else if (ch === ')') depth--
      if (ch === ',' && depth === 0) { parts.push(cur); cur = '' }
      else cur += ch
    }
    if (cur.trim()) parts.push(cur)
    return parts.map(c => {
      c = c.trim()
      const asM = c.match(/\s+AS\s+["'`]?([a-zA-Z0-9_]+)["'`]?\s*$/i)
      if (asM) return asM[1]
      let token = c.split(/\s+/).pop()
      if (token.includes('.')) token = token.split('.').pop()
      return token.replace(/["'`]/g, '')
    }).filter(c => c && /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(c))
  }, [displaySqlValue])

  // DB-detected columns win (they resolve SELECT *); else fall back to regex parse
  const displaySqlColumns = (detectedCols && detectedCols.length) ? detectedCols : parsedSqlColumns
  const usesSelectStar = /select\s+\*/i.test(displaySqlValue || '')

  const handleSaveDisplaySql = async () => {
    setDisplaySqlSaving(true)
    try {
      // Only keep mappings whose SQL column still exists in the query
      const cleanMap: any = {}
      displaySqlColumns.forEach(sc => { if (displaySqlMapping[sc]) cleanMap[sc] = displaySqlMapping[sc] })
      await adminApi.setDisplaySql(tableCode, displaySqlValue, cleanMap)
      qc.invalidateQueries({ queryKey: ['admin-table', tableCode] })
    } catch (e) {
      console.error('Display SQL save failed', e)
    } finally {
      setDisplaySqlSaving(false)
    }
  }

  // ── Theme / style settings ───────────────────────────────────────────────
  const [showStyle, setShowStyle] = useState(false)
  const [showDocs,  setShowDocs]  = useState(false)
  const [styleTab, setStyleTab]   = useState('form')
  const [themeForm, setThemeForm] = useState<any>({
    primary_color:      tableData?.primary_color     ?? '#6366f1',
    section_style:      tableData?.section_style     ?? 'card',
    form_columns:       tableData?.form_columns      ?? 4,
    form_width:         tableData?.form_width        ?? 'normal',
    save_button_label:  tableData?.save_button_label ?? 'Save',
    header_style:       tableData?.header_style      ?? 'gradient',
    input_style:        tableData?.input_style       ?? 'outlined',
    label_position:     tableData?.label_position    ?? 'top',
    section_config:     tableData?.section_config    ?? {},
    list_row_density:   tableData?.list_row_density  ?? 'normal',
    list_columns_order: tableData?.list_columns_order ?? null,
    save_btn_variant:   tableData?.save_btn_variant  ?? 'primary',
    new_record_label:   tableData?.new_record_label  ?? '',
    header_color_2:     tableData?.header_color_2    ?? '',
    border_radius:      tableData?.border_radius     ?? 'rounded',
    list_zebra:         tableData?.list_zebra        ?? false,
    list_show_ref:      tableData?.list_show_ref     ?? true,
    list_show_status:   tableData?.list_show_status  ?? true,
    list_show_date:     tableData?.list_show_date    ?? true,
    list_wrap:          tableData?.list_wrap         ?? true,
    list_page_size:     tableData?.list_page_size    ?? 100,
    list_show_sr_no:    tableData?.list_show_sr_no   ?? true,
    list_show_export:   tableData?.list_show_export  ?? false,
  })
  const [sectionEditKey, setSectionEditKey] = useState<any>(null)

  // Sync themeForm when tableData loads
  useEffect(() => {
    if (tableData) setThemeForm({
      primary_color:      tableData.primary_color     ?? '#6366f1',
      section_style:      tableData.section_style     ?? 'card',
      form_columns:       tableData.form_columns      ?? 4,
      form_width:         tableData.form_width        ?? 'normal',
      save_button_label:  tableData.save_button_label ?? 'Save',
      header_style:       tableData.header_style      ?? 'gradient',
      input_style:        tableData.input_style       ?? 'outlined',
      label_position:     tableData.label_position    ?? 'top',
      section_config:     tableData.section_config    ?? {},
      list_row_density:   tableData.list_row_density  ?? 'normal',
      list_columns_order: tableData.list_columns_order ?? null,
      save_btn_variant:   tableData.save_btn_variant  ?? 'primary',
      new_record_label:   tableData.new_record_label  ?? '',
      header_color_2:     tableData.header_color_2    ?? '',
      border_radius:      tableData.border_radius     ?? 'rounded',
      list_zebra:         tableData.list_zebra        ?? false,
      list_show_ref:      tableData.list_show_ref     ?? true,
      list_show_status:   tableData.list_show_status  ?? true,
      list_show_date:     tableData.list_show_date    ?? true,
      list_wrap:          tableData.list_wrap         ?? true,
      list_page_size:     tableData.list_page_size    ?? 100,
      list_show_sr_no:    tableData.list_show_sr_no   ?? true,
      list_show_export:   tableData.list_show_export  ?? false,
    })
  }, [tableData])

  // ── List column order helpers (for Style popover → List tab) ───────────────
  const _allListCols   = localColumns
  const _listIncCodes  = themeForm.list_columns_order
    ?? _allListCols.filter(c => c.show_in_list).sort((a, b) => (a.order_index || 0) - (b.order_index || 0)).map(c => c.column_code)
  const _listIncSet    = new Set(_listIncCodes)
  const _listIncCols   = _listIncCodes.map(code => _allListCols.find(c => c.column_code === code)).filter(Boolean)
  const _listExcCols   = _allListCols.filter(c => !_listIncSet.has(c.column_code))
  const moveListColUp   = (code) => { const a = [..._listIncCodes]; const i = a.indexOf(code); if (i > 0) { [a[i-1], a[i]] = [a[i], a[i-1]]; setThemeForm(f => ({ ...f, list_columns_order: a })) } }
  const moveListColDown = (code) => { const a = [..._listIncCodes]; const i = a.indexOf(code); if (i < a.length-1) { [a[i], a[i+1]] = [a[i+1], a[i]]; setThemeForm(f => ({ ...f, list_columns_order: a })) } }
  const addListCol      = (code) => setThemeForm(f => ({ ...f, list_columns_order: [..._listIncCodes, code] }))
  const remListCol      = (code) => setThemeForm(f => ({ ...f, list_columns_order: _listIncCodes.filter(c => c !== code) }))
  const resetListCols   = () => setThemeForm(f => ({ ...f, list_columns_order: null }))

  const handleThemeApply = async () => {
    try {
      await client.patch(`/admin/tables/${tableCode}/theme`, themeForm)
      qc.invalidateQueries({ queryKey: ['admin-table', tableCode] })
      setGenerating(true)
      await adminApi.generate(tableCode)
      setNeedsRegen(false)
      setShowStyle(false)
    } catch (e) {
      alert(e.response?.data?.detail || 'Theme update failed')
    } finally {
      setGenerating(false)
    }
  }

  // ── Document Checklist Rules ──────────────────────────────────────────────
  const docTypesQuery = useQuery({
    queryKey: ['doc-types-for-builder'],
    queryFn: () => client.get('/admin/doc-types').then(r => r.data),
    enabled: showDocs,
  })
  const allDocTypes = docTypesQuery.data || []

  const docRulesQuery = useQuery({
    queryKey: ['doc-checklist-rules', tableCode],
    queryFn: () => client.get(`/admin/doc-checklist?table_code=${tableCode}`).then(r => r.data),
    enabled: showDocs && !!tableCode,
  })
  const docRules = docRulesQuery.data || []

  const wfStagesQuery = useQuery({
    queryKey: ['wf-stages-for-docs', tableData?.workflow_code],
    queryFn: () => client.get(`/admin/workflows/${tableData.workflow_code}/stages`).then(r => r.data.filter(s => s.in_workflow)),
    enabled: showDocs && !!tableData?.workflow_code,
  })
  const wfStages = wfStagesQuery.data || []

  const ruleFor = (dt) => docRules.find(r => r.checklist_code === `${tableCode}_${dt.doc_type_code}`)

  const toggleDocRuleMut = useMutation({
    mutationFn: ({ docType, existingRuleId }: any) => existingRuleId
      ? client.delete(`/admin/doc-checklist/${existingRuleId}`)
      : client.post('/admin/doc-checklist', {
          checklist_code: `${tableCode}_${docType.doc_type_code}`,
          document_name:  docType.doc_type_name,
          description:    docType.description || null,
          table_code:     tableCode,
          is_mandatory:   true,
          allowed_types:  docType.allowed_formats?.length ? docType.allowed_formats : ['pdf', 'jpg', 'png', 'docx', 'xlsx'],
          max_size_mb:    docType.max_size_mb || 10,
        }).then(r => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['doc-checklist-rules', tableCode] }),
  })

  const updateDocRuleMut = useMutation({
    mutationFn: ({ ruleId, ...data }: any) => client.put(`/admin/doc-checklist/${ruleId}`, data).then(r => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['doc-checklist-rules', tableCode] }),
  })

  // Group names derived from enabled rules
  const docGroupMap = docRules.reduce((acc, r) => {
    if (r.group_name) {
      if (!acc[r.group_name]) acc[r.group_name] = { policy: r.group_policy || 'ALL', rules: [] }
      acc[r.group_name].rules.push(r)
    }
    return acc
  }, {})
  const docGroupNames = Object.keys(docGroupMap)

  const changeGroupPolicyMut = useMutation({
    mutationFn: ({ groupName, policy }: any) =>
      Promise.all(
        docGroupMap[groupName]?.rules.map(r =>
          client.put(`/admin/doc-checklist/${r.id}`, { group_policy: policy })
        ) || []
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['doc-checklist-rules', tableCode] }),
  })

  // ── Save button position ─────────────────────────────────────────────────
  const handleSaveBtnPos = async (pos) => {
    try {
      await client.patch(`/admin/tables/${tableCode}/save-button-position`, { save_button_position: pos })
      qc.invalidateQueries({ queryKey: ['admin-table', tableCode] })
      // Auto-regenerate so the baked SAVE_BTN_POS constant in the generated file updates immediately
      setGenerating(true)
      await adminApi.generate(tableCode)
      setNeedsRegen(false)
    } catch (e) {
      const detail = e.response?.data?.detail
      const status = e.response?.status
      const msg = typeof detail === 'string' ? detail : (e.message || 'Update failed')
      console.error('save-button-position failed', status, e.response?.data)
      alert(`Update failed (${status || 'network error'}): ${msg}`)
    } finally {
      setGenerating(false)
    }
  }

  // ── Generate ──────────────────────────────────────────────────────────────
  const handleGenerate = async () => {
    setGenerating(true)
    try {
      await adminApi.generate(tableCode)
      setNeedsRegen(false)
      alert('Form regenerated successfully! The layout changes are now live.')
    } catch (e) {
      alert(e.response?.data?.detail || 'Generation failed')
    } finally {
      setGenerating(false)
    }
  }

  if (isLoading) return (
    <div className="flex items-center justify-center h-full p-8 text-slate-400 gap-2">
      <Loader2 className="h-6 w-6 animate-spin" /> Loading form…
    </div>
  )

  return (
    <div className="flex flex-col h-full overflow-hidden bg-slate-50">
      {/* ── Top bar ─────────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between px-4 py-2.5 bg-white border-b border-slate-200 flex-shrink-0">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate(`/admin/table-designer/${tableCode}`)}
            className="text-slate-500 hover:text-slate-700"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
            <p className="font-semibold text-slate-800 text-sm">
              Form Builder — {tableData?.display_name}
            </p>
            <p className="text-xs text-slate-400 font-mono">form_{tableCode}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Preview toggle */}
          <button
            onClick={() => setPreview(v => !v)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
              preview
                ? 'bg-indigo-600 text-white'
                : 'bg-white border border-slate-300 text-slate-600 hover:border-indigo-300'
            }`}
          >
            {preview ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            {preview ? 'Exit Preview' : 'Preview'}
          </button>

          {/* Display SQL */}
          <button
            onClick={() => setShowDisplaySql(v => !v)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors border ${
              showDisplaySql
                ? 'bg-amber-500 border-amber-500 text-white'
                : 'bg-white border-amber-300 text-amber-700 hover:bg-amber-50'
            }`}
          >
            <Sparkles className="h-4 w-4" />
            Display SQL
          </button>

          {/* Form Rules */}
          <button
            onClick={() => navigate(`/admin/form-rules/${tableCode}`)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors bg-white border border-slate-300 text-slate-600 hover:border-amber-400 hover:text-amber-600"
          >
            <Zap className="h-4 w-4" />
            Rules
          </button>

          {/* Document Checklist */}
          <button
            onClick={() => setShowDocs(v => !v)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors border ${
              showDocs
                ? 'border-emerald-400 bg-emerald-50 text-emerald-700'
                : 'bg-white border-slate-300 text-slate-600 hover:border-emerald-400 hover:text-emerald-600'
            }`}
          >
            <FileCheck className="h-4 w-4" />
            Docs
          </button>

          {/* Backend-only toggle */}
          <button
            onClick={handleToggleBackendOnly}
            title="Backend-only: creates the DB table without generating a form UI or API router"
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors border ${
              tableData?.is_backend_only
                ? 'bg-amber-500 border-amber-500 text-white'
                : 'bg-white border-slate-300 text-slate-600 hover:border-amber-400 hover:text-amber-600'
            }`}
          >
            <Settings2 className="h-4 w-4" />
            {tableData?.is_backend_only ? 'Backend Only' : 'Backend Only'}
          </button>

          {/* Save button position */}
          {!tableData?.is_backend_only && (
            <div className="flex items-center gap-1 border border-slate-200 rounded-lg overflow-hidden bg-white">
              {['HEADER', 'BOTH', 'BOTTOM'].map((pos) => {
                const active = (tableData?.save_button_position ?? 'BOTTOM') === pos
                return (
                  <button
                    key={pos}
                    onClick={() => handleSaveBtnPos(pos)}
                    title={`Save button: ${pos}`}
                    className={`px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      active ? 'bg-indigo-600 text-white' : 'text-slate-500 hover:bg-slate-50'
                    }`}
                  >
                    {pos === 'HEADER' ? 'Top' : pos === 'BOTTOM' ? 'Bottom' : 'Both'}
                  </button>
                )
              })}
            </div>
          )}

          {/* Style / Theme */}
          {!tableData?.is_backend_only && (
            <div className="relative">
              <button
                onClick={() => setShowStyle(v => !v)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors border ${
                  showStyle
                    ? 'border-violet-400 bg-violet-50 text-violet-700'
                    : 'bg-white border-slate-300 text-slate-600 hover:border-violet-400 hover:text-violet-600'
                }`}
              >
                <Palette className="h-4 w-4" />
                Style
              </button>

              {showStyle && (
                <div className="absolute right-0 top-full mt-1 z-50 bg-white border border-slate-200 rounded-xl shadow-xl p-4 w-80 max-h-[80vh] overflow-y-auto"
                  style={{ boxShadow: '0 8px 32px rgba(0,0,0,0.14)' }}>
                  {/* Tabs */}
                  <div className="flex border-b border-slate-200 mb-3 -mx-1">
                    {[['form','Form'],['list','List']].map(([k, l]) => (
                      <button key={k} type="button"
                        onClick={() => setStyleTab(k)}
                        className={`flex-1 pb-2 text-xs font-semibold transition-colors border-b-2 ${styleTab === k ? 'text-violet-700 border-violet-600' : 'text-slate-400 border-transparent hover:text-slate-600'}`}>
                        {l}
                      </button>
                    ))}
                  </div>

                  {styleTab === 'form' && (<>
                    {/* Primary color */}
                    <div className="mb-3">
                      <label className="text-xs text-slate-600 font-medium block mb-1">Accent Color</label>
                      <div className="flex items-center gap-2 mb-2">
                        <input type="color" value={themeForm.primary_color}
                          onChange={e => setThemeForm(f => ({ ...f, primary_color: e.target.value }))}
                          className="h-8 w-10 rounded border border-slate-200 cursor-pointer p-0.5 flex-shrink-0" />
                        <input type="text" value={themeForm.primary_color}
                          onChange={e => setThemeForm(f => ({ ...f, primary_color: e.target.value }))}
                          className="flex-1 text-xs font-mono border border-slate-200 rounded px-2 py-1.5 text-slate-700 min-w-0" />
                      </div>
                      <div className="flex gap-1.5 flex-wrap">
                        {['#6366f1','#2563eb','#059669','#dc2626','#d97706','#7c3aed','#0891b2','#334155'].map(c => (
                          <button key={c} type="button"
                            onClick={() => setThemeForm(f => ({ ...f, primary_color: c }))}
                            className="w-6 h-6 rounded-full border-2 flex-shrink-0 transition-transform hover:scale-110"
                            style={{ background: c, borderColor: themeForm.primary_color === c ? '#1e293b' : 'transparent', boxShadow: themeForm.primary_color === c ? '0 0 0 1px #1e293b' : 'none' }} />
                        ))}
                      </div>
                    </div>

                    {/* Header style */}
                    <div className="mb-3">
                      <label className="text-xs text-slate-600 font-medium block mb-1">Header Style</label>
                      <div className="flex gap-1">
                        {[['gradient','Gradient'],['solid','Solid'],['minimal','Minimal'],['none','None']].map(([v,l]) => (
                          <button key={v} type="button"
                            onClick={() => setThemeForm(f => ({ ...f, header_style: v }))}
                            className={`flex-1 py-1.5 text-xs rounded-lg font-medium border transition-colors ${themeForm.header_style === v ? 'bg-violet-600 text-white border-violet-600' : 'bg-white text-slate-600 border-slate-200 hover:border-violet-300'}`}>{l}</button>
                        ))}
                      </div>
                    </div>

                    {/* Gradient second color — only when gradient selected */}
                    {themeForm.header_style === 'gradient' && (
                      <div className="mb-3">
                        <label className="text-xs text-slate-600 font-medium block mb-1">Gradient Start Color</label>
                        <div className="flex items-center gap-2 mb-2">
                          <input type="color" value={themeForm.header_color_2 || '#1e2044'}
                            onChange={e => setThemeForm(f => ({ ...f, header_color_2: e.target.value }))}
                            className="h-8 w-10 rounded border border-slate-200 cursor-pointer p-0.5 flex-shrink-0" />
                          <input type="text" value={themeForm.header_color_2 || '#1e2044'}
                            onChange={e => setThemeForm(f => ({ ...f, header_color_2: e.target.value }))}
                            className="flex-1 text-xs font-mono border border-slate-200 rounded px-2 py-1.5 text-slate-700 min-w-0" />
                        </div>
                        <div className="flex gap-1.5 flex-wrap">
                          {['#1e2044','#0f172a','#1e3a5f','#134e4a','#3b0764','#1c1917','#1e1b4b','#052e16'].map(c => (
                            <button key={c} type="button"
                              onClick={() => setThemeForm(f => ({ ...f, header_color_2: c }))}
                              className="w-6 h-6 rounded-full border-2 flex-shrink-0 transition-transform hover:scale-110"
                              style={{ background: c, borderColor: (themeForm.header_color_2 || '#1e2044') === c ? '#fff' : 'transparent', outline: (themeForm.header_color_2 || '#1e2044') === c ? '2px solid #334155' : 'none' }} />
                          ))}
                        </div>
                        {/* Live gradient preview */}
                        <div className="mt-2 h-6 rounded-md"
                          style={{ background: `linear-gradient(135deg, ${themeForm.header_color_2 || '#1e2044'} 0%, ${themeForm.primary_color} 100%)` }} />
                      </div>
                    )}

                    {/* Border radius preset */}
                    <div className="mb-3">
                      <label className="text-xs text-slate-600 font-medium block mb-1">Corner Radius</label>
                      <div className="flex gap-1">
                        {[['sharp','Sharp'],['rounded','Rounded'],['pill','Pill']].map(([v,l]) => (
                          <button key={v} type="button"
                            onClick={() => setThemeForm(f => ({ ...f, border_radius: v }))}
                            className={`flex-1 py-1.5 text-xs font-medium border transition-colors ${themeForm.border_radius === v ? 'bg-violet-600 text-white border-violet-600' : 'bg-white text-slate-600 border-slate-200 hover:border-violet-300'}`}
                            style={{ borderRadius: v === 'sharp' ? '2px' : v === 'pill' ? '9999px' : '8px' }}>{l}</button>
                        ))}
                      </div>
                    </div>

                    {/* Section style */}
                    <div className="mb-3">
                      <label className="text-xs text-slate-600 font-medium block mb-1">Section Style</label>
                      <div className="flex gap-1">
                        {[['card','Card'],['flat','Flat'],['bordered','Bordered']].map(([v,l]) => (
                          <button key={v} type="button"
                            onClick={() => setThemeForm(f => ({ ...f, section_style: v }))}
                            className={`flex-1 py-1.5 text-xs rounded-lg font-medium border transition-colors ${themeForm.section_style === v ? 'bg-violet-600 text-white border-violet-600' : 'bg-white text-slate-600 border-slate-200 hover:border-violet-300'}`}>{l}</button>
                        ))}
                      </div>
                    </div>

                    {/* Input style */}
                    <div className="mb-3">
                      <label className="text-xs text-slate-600 font-medium block mb-1">Input Style</label>
                      <div className="flex gap-1">
                        {[['outlined','Outlined'],['filled','Filled'],['rounded','Rounded']].map(([v,l]) => (
                          <button key={v} type="button"
                            onClick={() => setThemeForm(f => ({ ...f, input_style: v }))}
                            className={`flex-1 py-1.5 text-xs rounded-lg font-medium border transition-colors ${themeForm.input_style === v ? 'bg-violet-600 text-white border-violet-600' : 'bg-white text-slate-600 border-slate-200 hover:border-violet-300'}`}>{l}</button>
                        ))}
                      </div>
                    </div>

                    {/* Label position */}
                    <div className="mb-3">
                      <label className="text-xs text-slate-600 font-medium block mb-1">Label Position</label>
                      <div className="flex gap-1">
                        {[['top','Top'],['left','Left']].map(([v,l]) => (
                          <button key={v} type="button"
                            onClick={() => setThemeForm(f => ({ ...f, label_position: v }))}
                            className={`flex-1 py-1.5 text-xs rounded-lg font-medium border transition-colors ${themeForm.label_position === v ? 'bg-violet-600 text-white border-violet-600' : 'bg-white text-slate-600 border-slate-200 hover:border-violet-300'}`}>{l}</button>
                        ))}
                      </div>
                    </div>

                    {/* Grid columns */}
                    <div className="mb-3">
                      <label className="text-xs text-slate-600 font-medium block mb-1">Grid Columns</label>
                      <div className="flex gap-1">
                        {[1,2,3,4].map(n => (
                          <button key={n} type="button"
                            onClick={() => setThemeForm(f => ({ ...f, form_columns: n }))}
                            className={`flex-1 py-1.5 text-xs rounded-lg font-medium border transition-colors ${themeForm.form_columns === n ? 'bg-violet-600 text-white border-violet-600' : 'bg-white text-slate-600 border-slate-200 hover:border-violet-300'}`}>{n}</button>
                        ))}
                      </div>
                    </div>

                    {/* Form width */}
                    <div className="mb-3">
                      <label className="text-xs text-slate-600 font-medium block mb-1">Form Width</label>
                      <div className="flex gap-1">
                        {[['compact','Compact'],['normal','Normal'],['wide','Wide'],['full','Full']].map(([v,l]) => (
                          <button key={v} type="button"
                            onClick={() => setThemeForm(f => ({ ...f, form_width: v }))}
                            className={`flex-1 py-1.5 text-xs rounded-lg font-medium border transition-colors ${themeForm.form_width === v ? 'bg-violet-600 text-white border-violet-600' : 'bg-white text-slate-600 border-slate-200 hover:border-violet-300'}`}>{l}</button>
                        ))}
                      </div>
                    </div>

                    {/* Save button label */}
                    <div className="mb-3">
                      <label className="text-xs text-slate-600 font-medium block mb-1">Save Button Label</label>
                      <input type="text" value={themeForm.save_button_label}
                        onChange={e => setThemeForm(f => ({ ...f, save_button_label: e.target.value }))}
                        className="w-full text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-700" />
                    </div>

                    {/* Save button style */}
                    <div className="mb-3">
                      <label className="text-xs text-slate-600 font-medium block mb-1">Save Button Style</label>
                      <div className="flex gap-1">
                        {[['primary','Primary'],['success','Success'],['warning','Warning'],['outline','Outline']].map(([v,l]) => (
                          <button key={v} type="button"
                            onClick={() => setThemeForm(f => ({ ...f, save_btn_variant: v }))}
                            className={`flex-1 py-1.5 text-xs rounded-lg font-medium border transition-colors ${themeForm.save_btn_variant === v ? 'bg-violet-600 text-white border-violet-600' : 'bg-white text-slate-600 border-slate-200 hover:border-violet-300'}`}>{l}</button>
                        ))}
                      </div>
                    </div>
                  </>)}

                  {styleTab === 'list' && (<>
                    {/* List Columns */}
                    <div className="mb-3">
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-xs text-slate-600 font-medium">List Columns</label>
                        {themeForm.list_columns_order && (
                          <button type="button" onClick={resetListCols}
                            className="text-[10px] text-slate-400 hover:text-red-500 transition-colors">
                            Reset to defaults
                          </button>
                        )}
                      </div>
                      {/* Included columns */}
                      <div className="border border-slate-200 rounded-lg overflow-hidden mb-1.5">
                        {_listIncCols.length === 0 ? (
                          <p className="text-xs text-slate-400 p-2 text-center">No columns selected</p>
                        ) : _listIncCols.map((col, idx) => (
                          <div key={col.column_code} className="flex items-center gap-1.5 px-2 py-1.5 text-xs border-b border-slate-100 last:border-0 bg-white hover:bg-slate-50">
                            <span className="flex-1 text-slate-700 truncate">{col.column_label}</span>
                            <button type="button" onClick={() => moveListColUp(col.column_code)} disabled={idx === 0}
                              className="p-0.5 text-slate-400 hover:text-slate-700 disabled:opacity-30">↑</button>
                            <button type="button" onClick={() => moveListColDown(col.column_code)} disabled={idx === _listIncCols.length - 1}
                              className="p-0.5 text-slate-400 hover:text-slate-700 disabled:opacity-30">↓</button>
                            <button type="button" onClick={() => remListCol(col.column_code)}
                              className="p-0.5 text-slate-400 hover:text-red-500">✕</button>
                          </div>
                        ))}
                      </div>
                      {/* Excluded columns */}
                      {_listExcCols.length > 0 && (
                        <div className="border border-dashed border-slate-200 rounded-lg overflow-hidden">
                          {_listExcCols.map(col => (
                            <div key={col.column_code} className="flex items-center gap-1.5 px-2 py-1.5 text-xs border-b border-slate-100 last:border-0 bg-slate-50">
                              <span className="flex-1 text-slate-400 truncate">{col.column_label}</span>
                              <button type="button" onClick={() => addListCol(col.column_code)}
                                className="px-1.5 py-0.5 text-[10px] rounded border border-indigo-300 text-indigo-600 hover:bg-indigo-50">+ Add</button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* List row density */}
                    <div className="mb-3">
                      <label className="text-xs text-slate-600 font-medium block mb-1">Row Density</label>
                      <div className="flex gap-1">
                        {[['compact','Compact'],['normal','Normal'],['comfortable','Comfort']].map(([v,l]) => (
                          <button key={v} type="button"
                            onClick={() => setThemeForm(f => ({ ...f, list_row_density: v }))}
                            className={`flex-1 py-1.5 text-xs rounded-lg font-medium border transition-colors ${themeForm.list_row_density === v ? 'bg-violet-600 text-white border-violet-600' : 'bg-white text-slate-600 border-slate-200 hover:border-violet-300'}`}>{l}</button>
                        ))}
                      </div>
                    </div>

                    {/* Zebra stripes */}
                    <div className="mb-3">
                      <label className="text-xs text-slate-600 font-medium block mb-1">Row Stripes</label>
                      <button type="button"
                        onClick={() => setThemeForm(f => ({ ...f, list_zebra: !f.list_zebra }))}
                        className={`w-full py-1.5 text-xs rounded-lg font-medium border transition-colors flex items-center justify-center gap-1.5 ${themeForm.list_zebra ? 'bg-violet-600 text-white border-violet-600' : 'bg-white text-slate-600 border-slate-200 hover:border-violet-300'}`}>
                        <span>{themeForm.list_zebra ? '✓' : ''}</span> Alternating Zebra Rows
                      </button>
                    </div>

                    {/* System column visibility */}
                    <div className="mb-3">
                      <label className="text-xs text-slate-600 font-medium block mb-1.5">System Columns</label>
                      <div className="flex flex-col gap-1.5">
                        {[
                          { key: 'list_show_sr_no',  label: 'Sr No' },
                          { key: 'list_show_ref',    label: 'Reference' },
                          { key: 'list_show_status', label: 'Status' },
                          { key: 'list_show_date',   label: 'Date' },
                          { key: 'list_show_export', label: 'Export Button' },
                        ].map(({ key, label }) => (
                          <button key={key} type="button"
                            onClick={() => setThemeForm(f => ({ ...f, [key]: !f[key] }))}
                            className={`w-full py-1.5 text-xs rounded-lg font-medium border transition-colors flex items-center justify-center gap-1.5 ${themeForm[key] ? 'bg-violet-600 text-white border-violet-600' : 'bg-white text-slate-600 border-slate-200 hover:border-violet-300'}`}>
                            <span>{themeForm[key] ? '✓' : ''}</span> Show {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Cell text wrapping (form-level default) */}
                    <div className="mb-3">
                      <label className="text-xs text-slate-600 font-medium block mb-1.5">Cell Text</label>
                      <button type="button"
                        onClick={() => setThemeForm(f => ({ ...f, list_wrap: !f.list_wrap }))}
                        className={`w-full py-1.5 text-xs rounded-lg font-medium border transition-colors flex items-center justify-center gap-1.5 ${themeForm.list_wrap ? 'bg-violet-600 text-white border-violet-600' : 'bg-white text-slate-600 border-slate-200 hover:border-violet-300'}`}>
                        <span>{themeForm.list_wrap ? '✓' : ''}</span> Wrap long text
                      </button>
                      <p className="text-[10px] text-slate-400 mt-1 leading-snug">
                        Form-level default. Off = whole table stays single-line (scrolls sideways). A field can still turn its own wrap off in the field's Display tab.
                      </p>
                    </div>

                    {/* Records Per Page */}
                    <div className="mb-3">
                      <label className="text-xs text-slate-600 font-medium block mb-1">Records Per Page</label>
                      <input type="number" min="10" max="1000"
                        value={themeForm.list_page_size}
                        onChange={e => setThemeForm(f => ({ ...f, list_page_size: parseInt(e.target.value) || 100 }))}
                        className="w-full text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-700" />
                    </div>

                    {/* New Record label */}
                    <div className="mb-3">
                      <label className="text-xs text-slate-600 font-medium block mb-1">New Record Button Label</label>
                      <input type="text" value={themeForm.new_record_label}
                        onChange={e => setThemeForm(f => ({ ...f, new_record_label: e.target.value }))}
                        placeholder={`New ${tableData?.display_name || 'Record'}`}
                        className="w-full text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-700" />
                    </div>
                  </>)}

                  <button onClick={handleThemeApply} disabled={generating}
                    className="w-full py-2 rounded-lg text-sm font-semibold text-white flex items-center justify-center gap-2 disabled:opacity-50"
                    style={{ background: 'linear-gradient(135deg,#7c3aed,#6366f1)' }}>
                    {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}
                    Apply & Regenerate
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Regenerate */}
          <button
            onClick={handleGenerate}
            disabled={generating}
            className="bg-green-600 hover:bg-green-700 text-white px-3 py-1.5 rounded-lg text-sm font-medium flex items-center gap-1.5 disabled:opacity-50"
          >
            {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}
            Regenerate
          </button>
        </div>
      </div>

      {/* ── HEAD + collection tabs (HEAD_LINES forms only) ─────────────── */}
      {isHeadLines && (
        <div className="flex gap-0 border-b border-slate-200 bg-white px-4 flex-shrink-0 overflow-x-auto">
          {[{ code: 'HEAD', label: 'Header Fields', kind: '' }, ...COLLECTION_TABS].map(tab => (
            <button
              key={tab.code}
              onClick={() => { setActiveTab(tab.code); setSelectedField(null); setExtraSections([]) }}
              title={tab.kind}
              className={`px-5 py-2 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
                activeTab === tab.code
                  ? 'border-indigo-600 text-indigo-700'
                  : 'border-transparent text-slate-500 hover:text-slate-700'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}

      {/* ── Regeneration notice ─────────────────────────────────────────── */}
      {needsRegen && !preview && (
        <div className="flex items-center justify-between px-4 py-2 bg-amber-50 border-b border-amber-200 text-amber-800 text-xs flex-shrink-0">
          <span>⚠ Field order changed — click <strong>Regenerate</strong> to update the live form.</span>
          <button onClick={handleGenerate} disabled={generating}
            className="ml-4 px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded text-xs font-medium disabled:opacity-50">
            {generating ? 'Regenerating…' : 'Regenerate now'}
          </button>
        </div>
      )}

      {/* ── Body ────────────────────────────────────────────────────────── */}
      {preview ? (
        <FormPreview columns={effectiveLocalColumns} />
      ) : (
        <div className="flex flex-1 overflow-hidden">
          {/* Left — Wizard Steps (WIZARD/TABBED) or Sections list */}
          <div className="w-52 border-r border-slate-200 bg-white flex flex-col flex-shrink-0 overflow-hidden">
            {(tableData?.form_type === 'WIZARD' || tableData?.form_type === 'TABBED') ? (
              <StepsManager
                formType={tableData.form_type}
                columns={effectiveLocalColumns}
                tableCode={effectiveTc}
                onColumnsUpdated={setEffectiveLocalColumns}
                pendingSteps={pendingSteps}
                onPendingStepsChange={setPendingSteps}
                pendingSubSections={pendingSubSections}
                onPendingSubSectionsChange={setPendingSubSections}
                stepOrder={stepOrder}
                onStepOrderChange={setStepOrder}
              />
            ) : (
              <>
                <div className="px-3 py-3 border-b border-slate-100 flex-shrink-0">
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Sections</p>
                </div>
                <div className="flex-1 py-2 overflow-y-auto">
                  {sections.map((sec, secIdx) => (
                    <div key={sec}>
                      <div className="flex items-center justify-between px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 rounded-md mx-1">
                        <span className="truncate">{sec}</span>
                        <div className="flex items-center gap-1 flex-shrink-0 ml-1">
                          <span className="text-xs text-slate-400">{(grouped[sec] || []).length}</span>
                          {/* up/down stacked */}
                          <div className="flex flex-col">
                            <button
                              type="button"
                              onClick={() => handleMoveSectionUp(sec)}
                              disabled={secIdx === 0}
                              className="leading-none p-px rounded text-slate-500 hover:text-indigo-600 disabled:opacity-20 transition-colors"
                              title="Move up"
                            >
                              <ChevronUp className="h-2.5 w-2.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveSectionDown(sec)}
                              disabled={secIdx === sections.length - 1}
                              className="leading-none p-px rounded text-slate-500 hover:text-indigo-600 disabled:opacity-20 transition-colors"
                              title="Move down"
                            >
                              <ChevronDown className="h-2.5 w-2.5" />
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => setSectionEditKey(k => k === sec ? null : sec)}
                            className="p-0.5 rounded text-slate-300 hover:text-violet-600 transition-colors"
                            title="Section settings"
                          >
                            <Settings2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                      {sectionEditKey === sec && (
                        <div className="mx-1 mb-1 px-2.5 py-2 bg-violet-50 rounded-lg border border-violet-100 text-xs space-y-2">
                          <div>
                            <label className="text-slate-500 font-medium block mb-0.5">Icon</label>
                            <select
                              value={themeForm.section_config?.[sec]?.icon || ''}
                              onChange={e => setThemeForm(f => ({ ...f, section_config: { ...(f.section_config||{}), [sec]: { ...(f.section_config?.[sec]||{}), icon: e.target.value || undefined } } }))}
                              className="w-full text-xs border border-slate-200 rounded px-2 py-1 bg-white"
                            >
                              <option value="">None</option>
                              {SECTION_ICON_OPTIONS.map(({ name, label }) => (
                                <option key={name} value={name}>{label}</option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="text-slate-500 font-medium block mb-0.5">Description</label>
                            <input
                              type="text"
                              value={themeForm.section_config?.[sec]?.description || ''}
                              onChange={e => setThemeForm(f => ({ ...f, section_config: { ...(f.section_config||{}), [sec]: { ...(f.section_config?.[sec]||{}), description: e.target.value || undefined } } }))}
                              className="w-full text-xs border border-slate-200 rounded px-2 py-1"
                              placeholder="Optional subtitle…"
                            />
                          </div>
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={!!themeForm.section_config?.[sec]?.collapsible}
                              onChange={e => setThemeForm(f => ({ ...f, section_config: { ...(f.section_config||{}), [sec]: { ...(f.section_config?.[sec]||{}), collapsible: e.target.checked } } }))}
                            />
                            <span className="text-slate-600">Collapsible</span>
                          </label>
                          <button
                            onClick={handleThemeApply}
                            disabled={generating}
                            className="w-full py-1 rounded text-[11px] font-semibold text-white flex items-center justify-center gap-1 disabled:opacity-50"
                            style={{ background: 'linear-gradient(135deg,#7c3aed,#6366f1)' }}
                          >
                            {generating ? <Loader2 className="h-3 w-3 animate-spin" /> : <Zap className="h-3 w-3" />}
                            Apply &amp; Regenerate
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
                {/* Add Section */}
                {showAddSection ? (
                  <div className="p-2 border-t border-slate-100 flex-shrink-0">
                    <input
                      autoFocus
                      value={newSectionName}
                      onChange={e => setNewSectionName(e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter') handleAddSection(); if (e.key === 'Escape') setShowAddSection(false) }}
                      placeholder="Section name…"
                      className="input text-xs py-1.5 mb-1"
                    />
                    <div className="flex gap-1">
                      <button onClick={handleAddSection} className="flex-1 text-xs bg-indigo-600 text-white py-1 rounded">Add</button>
                      <button onClick={() => setShowAddSection(false)} className="text-xs text-slate-400 px-2">✕</button>
                    </div>
                  </div>
                ) : (
                  <button
                    onClick={() => setShowAddSection(true)}
                    className="flex items-center gap-2 px-3 py-2 text-sm text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 mx-1 mb-1 rounded-md transition-colors flex-shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Section
                  </button>
                )}
              </>
            )}
          </div>

          {/* Centre — Form canvas */}
          <div className="flex-1 overflow-y-auto p-6">
            <div className="max-w-2xl">
              {isWizardLike ? (
                (wizardGroups || []).map(({ step, subs }) => (
                  <div key={step} className="mb-8">
                    {/* Step header */}
                    <div className="flex items-center gap-3 mb-4">
                      <div className="h-px flex-1 bg-indigo-200" />
                      <span className="text-[11px] font-bold text-indigo-600 uppercase tracking-widest px-3 py-1 bg-indigo-50 border border-indigo-200 rounded-full">
                        {step}
                      </span>
                      <div className="h-px flex-1 bg-indigo-200" />
                    </div>
                    {/* Sub-sections / direct step fields */}
                    {subs.map(({ fullName, displayName }) => (
                      <SectionBlock
                        key={fullName}
                        sectionName={fullName}
                        displayName={displayName || undefined}
                        fields={grouped[fullName] || []}
                        selectedField={selectedField}
                        onSelect={setSelectedField}
                        onMoveField={(col, idx, dir) => handleMoveField(col, idx, dir)}
                        onMoveToSection={handleMoveToSection}
                        sections={sections}
                        draggingId={draggingId}
                        dragOverId={dragOverId}
                        onDragStart={handleDragStart}
                        onDragOver={handleDragOver}
                        onDrop={handleDrop}
                        onDragEnd={handleDragEnd}
                        onRenameSection={(oldFull, newDisplay) => {
                          const newFull = displayName != null
                            ? `${step} || ${newDisplay}`
                            : newDisplay
                          handleRenameSection(oldFull, newFull)
                        }}
                        onDeleteSection={handleDeleteSection}
                        canDelete={sections.length > 1}
                        onDeleteField={handleDeleteField}
                        onSortFields={handleBulkSort}
                      />
                    ))}
                  </div>
                ))
              ) : (
                sections.map(sec => (
                  <SectionBlock
                    key={sec}
                    sectionName={sec}
                    fields={grouped[sec] || []}
                    selectedField={selectedField}
                    onSelect={setSelectedField}
                    onMoveField={(col, idx, dir) => handleMoveField(col, idx, dir)}
                    onMoveToSection={handleMoveToSection}
                    sections={sections}
                    draggingId={draggingId}
                    dragOverId={dragOverId}
                    onDragStart={handleDragStart}
                    onDragOver={handleDragOver}
                    onDrop={handleDrop}
                    onDragEnd={handleDragEnd}
                    onRenameSection={handleRenameSection}
                    onDeleteSection={handleDeleteSection}
                    canDelete={sections.length > 1}
                    onDeleteField={handleDeleteField}
                    onSortFields={handleBulkSort}
                  />
                ))
              )}

              {effectiveLocalColumns.length === 0 && (
                <div className="text-center py-16 text-slate-400">
                  <p className="text-sm">No columns defined yet.</p>
                  <p className="text-xs mt-1">Add columns in the Table Editor first.</p>
                </div>
              )}
            </div>
          </div>

          {/* Right — Full field config panel (4 tabs) */}
          <div className="w-72 border-l border-slate-200 bg-white flex-shrink-0">
            {selectedField ? (
              <FieldConfigPanel
                key={selectedField.id}
                col={selectedField}
                tableCode={effectiveTc}
                allColumns={effectiveLocalColumns}
                existingSections={sections}
                formType={tableData?.form_type}
                pendingSteps={pendingSteps}
                pendingSubSections={pendingSubSections}
                isLinesColumn={activeTab !== 'HEAD'}
                onSave={(updates) => handleSaveField(selectedField.id, updates)}
                isSaving={saving === selectedField.id}
              />
            ) : (
              <div className="flex flex-col items-center justify-center h-full text-slate-400 px-4 text-center">
                <Settings2 className="h-8 w-8 mb-3 text-slate-300" />
                <p className="text-sm font-medium text-slate-500">Field Configuration</p>
                <p className="text-xs mt-1 leading-relaxed">
                  Click any field on the canvas to configure:<br />
                  display, source, validation, and dependencies
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Section Delete Modal ────────────────────────────────────────────── */}
      {sectionDeleteModal && (
        <SectionDeleteModal
          sectionName={sectionDeleteModal.sectionName}
          fieldCount={sectionDeleteModal.fields.length}
          otherSections={sections.filter(s => s !== sectionDeleteModal.sectionName)}
          onMoveFields={(target) => handleConfirmDeleteSection(sectionDeleteModal.sectionName, target)}
          onDeleteWithFields={() => handleDeleteSectionWithFields(sectionDeleteModal.sectionName)}
          onCancel={() => setSectionDeleteModal(null)}
        />
      )}

      {/* ── Document Checklist Drawer ───────────────────────────────────────── */}
      {showDocs && (
        <div className="fixed inset-0 z-50 flex">
          <div className="flex-1 bg-black/20" onClick={() => setShowDocs(false)} />
          <div className="w-[480px] bg-white h-full shadow-2xl flex flex-col border-l border-slate-200">

            {/* Header */}
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between flex-shrink-0">
              <div>
                <h3 className="font-semibold text-slate-800 flex items-center gap-2">
                  <FileCheck className="h-4 w-4 text-emerald-600" />
                  Document Requirements
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Toggle which documents users must upload for <span className="font-mono text-slate-600">{tableCode}</span>
                  {docRules.length > 0 && (
                    <span className="ml-2 text-emerald-600 font-medium">{docRules.length} enabled</span>
                  )}
                </p>
              </div>
              <button onClick={() => setShowDocs(false)} className="text-slate-400 hover:text-slate-600 p-1 rounded">
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-4">
              {(docTypesQuery.isLoading || docRulesQuery.isLoading) ? (
                <div className="flex items-center justify-center py-12 text-slate-400 gap-2">
                  <Loader2 className="h-5 w-5 animate-spin" /> Loading…
                </div>
              ) : allDocTypes.length === 0 ? (
                <div className="text-center py-12 text-slate-500">
                  <FileCheck className="h-10 w-10 mx-auto mb-3 text-slate-300" />
                  <p className="font-medium text-sm">No document types defined</p>
                  <p className="text-xs mt-1 text-slate-400">Add document types in the Document Types page first</p>
                </div>
              ) : (() => {
                const catMap = allDocTypes.reduce((acc, dt) => {
                  const cat = dt.category || 'Uncategorised'
                  ;(acc[cat] = acc[cat] || []).push(dt)
                  return acc
                }, {})
                const cats = Object.keys(catMap).sort((a, b) =>
                  a === 'Uncategorised' ? 1 : b === 'Uncategorised' ? -1 : a.localeCompare(b)
                )
                return (
                  <div className="space-y-5">

                    {/* ── Groups summary (if any) ── */}
                    {docGroupNames.length > 0 && (
                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-2 px-1">Groups</div>
                        <div className="space-y-1.5">
                          {docGroupNames.map(gName => {
                            const g = docGroupMap[gName]
                            return (
                              <div key={gName} className="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50">
                                <span className="font-medium text-sm text-slate-700 flex-1">{gName}</span>
                                <span className="text-xs text-slate-400">{g.rules.length} doc{g.rules.length !== 1 ? 's' : ''}</span>
                                <select
                                  className="text-xs border border-slate-200 rounded px-2 py-1 bg-white focus:outline-none focus:border-violet-400"
                                  value={g.policy}
                                  onChange={e => changeGroupPolicyMut.mutate({ groupName: gName, policy: e.target.value })}
                                >
                                  <option value="ALL">All required</option>
                                  <option value="ANY_ONE">Any 1 required</option>
                                </select>
                              </div>
                            )
                          })}
                        </div>
                        <div className="h-px bg-slate-100 mt-4 mb-1" />
                      </div>
                    )}

                    {/* ── All doc types by category ── */}
                    {cats.map(cat => (
                      <div key={cat}>
                        <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-2 px-1">{cat}</div>
                        <div className="space-y-1.5">
                          {catMap[cat].map(dt => {
                            const rule = ruleFor(dt)
                            const isOn = !!rule
                            return (
                              <div key={dt.doc_type_code}
                                className={`rounded-xl border transition-all duration-200 ${isOn ? 'border-emerald-200 bg-emerald-50/30 shadow-sm' : 'border-slate-200 bg-white'}`}
                              >
                                {/* Toggle + name row */}
                                <div className="flex items-center gap-3 px-3 py-3">
                                  {/* Main toggle */}
                                  <button type="button"
                                    disabled={toggleDocRuleMut.isPending}
                                    onClick={() => toggleDocRuleMut.mutate({ docType: dt, existingRuleId: rule?.id })}
                                    className={`relative w-11 h-6 rounded-full transition-colors duration-200 flex-shrink-0 focus:outline-none focus:ring-2 focus:ring-offset-1 ${isOn ? 'bg-emerald-500 focus:ring-emerald-400' : 'bg-slate-200 hover:bg-slate-300 focus:ring-slate-300'}`}
                                  >
                                    <span className={`absolute top-0.5 w-5 h-5 bg-white rounded-full shadow-sm transition-transform duration-200 ${isOn ? 'translate-x-5' : 'translate-x-0.5'}`} />
                                  </button>
                                  <div className="flex-1 min-w-0">
                                    <span className={`font-medium text-sm ${isOn ? 'text-slate-800' : 'text-slate-500'}`}>{dt.doc_type_name}</span>
                                    {dt.description && <p className="text-xs text-slate-400 truncate mt-0.5">{dt.description}</p>}
                                  </div>
                                  {dt.allowed_formats?.length > 0 && (
                                    <span className="text-[11px] text-slate-400 flex-shrink-0 font-mono">{dt.allowed_formats.join(', ')}</span>
                                  )}
                                </div>

                                {/* Settings — only when enabled */}
                                {isOn && (
                                  <div className="px-3 pb-3 pt-2 border-t border-emerald-100 space-y-2.5">
                                    {/* Row 1: Mandatory toggle + When select */}
                                    <div className="flex items-center gap-3">
                                      {/* Mandatory toggle */}
                                      <div className="flex items-center gap-2 flex-shrink-0">
                                        <button type="button"
                                          onClick={() => updateDocRuleMut.mutate({ ruleId: rule.id, is_mandatory: !rule.is_mandatory })}
                                          className={`relative w-9 h-5 rounded-full transition-colors duration-200 flex-shrink-0 focus:outline-none ${rule.is_mandatory ? 'bg-red-500' : 'bg-slate-200 hover:bg-slate-300'}`}
                                        >
                                          <span className={`absolute top-0.5 w-4 h-4 bg-white rounded-full shadow-sm transition-transform duration-200 ${rule.is_mandatory ? 'translate-x-4' : 'translate-x-0.5'}`} />
                                        </button>
                                        <span className={`text-xs font-semibold ${rule.is_mandatory ? 'text-red-600' : 'text-slate-400'}`}>
                                          {rule.is_mandatory ? 'Mandatory' : 'Optional'}
                                        </span>
                                      </div>
                                      {/* Stage select */}
                                      <div className="flex items-center gap-1.5 flex-1 min-w-0">
                                        <span className="text-[11px] text-slate-400 flex-shrink-0 font-medium">When:</span>
                                        <select
                                          className="flex-1 text-xs border border-slate-200 rounded-lg px-2 py-1.5 bg-white focus:outline-none focus:border-emerald-400 focus:ring-1 focus:ring-emerald-300 min-w-0"
                                          value={rule.applicable_stage || ''}
                                          onChange={e => updateDocRuleMut.mutate({ ruleId: rule.id, applicable_stage: e.target.value || null })}
                                        >
                                          <option value="">Always</option>
                                          {wfStages.map(s => <option key={s.stage_code} value={s.stage_code}>{s.stage_name}</option>)}
                                        </select>
                                      </div>
                                    </div>
                                    {/* Row 2: Group select */}
                                    <div className="flex items-center gap-1.5">
                                      <span className="text-[11px] text-slate-400 flex-shrink-0 font-medium">Group:</span>
                                      <select
                                        className="flex-1 text-xs border border-slate-200 rounded-lg px-2 py-1.5 bg-white focus:outline-none focus:border-violet-400 focus:ring-1 focus:ring-violet-300"
                                        value={rule.group_name || ''}
                                        onChange={e => {
                                          const val = e.target.value
                                          if (val === '__new__') {
                                            const name = window.prompt('New group name:')?.trim()
                                            if (name) updateDocRuleMut.mutate({ ruleId: rule.id, group_name: name, group_policy: 'ALL' })
                                          } else {
                                            updateDocRuleMut.mutate({
                                              ruleId: rule.id,
                                              group_name: val || null,
                                              group_policy: val ? (docGroupMap[val]?.policy || 'ALL') : null,
                                            })
                                          }
                                        }}
                                      >
                                        <option value="">No group</option>
                                        {docGroupNames.map(g => <option key={g} value={g}>{g}</option>)}
                                        <option value="__new__">+ New group…</option>
                                      </select>
                                    </div>
                                  </div>
                                )}
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )
              })()}
            </div>
          </div>
        </div>
      )}

      {/* ── Display SQL Drawer ─────────────────────────────────────────────── */}
      {showDisplaySql && (
        <div className="fixed inset-0 z-50 flex">
          <div className="flex-1 bg-black/20" onClick={() => setShowDisplaySql(false)} />
          <div className="flex h-full shadow-2xl">

            {/* SQL Editor panel */}
            <div className="w-[380px] bg-white flex flex-col border-l border-slate-200">
              {/* Header */}
              <div className="px-4 py-3 flex items-center justify-between flex-shrink-0"
                style={{ background: 'linear-gradient(135deg,#f59e0b 0%,#d97706 100%)' }}>
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <Code2 className="h-4 w-4" /> Display SQL
                  </h3>
                  <p className="text-[10px] text-amber-100 mt-0.5">Runs on form load · populates "Exclude from Save" fields</p>
                </div>
                <button onClick={() => setShowDisplaySql(false)}
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-white/70 hover:text-white hover:bg-white/15 transition-all">
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Display-only field codes hint */}
              {(() => {
                const dispFields = (tableData?.columns || []).filter(c => c.exclude_from_save)
                return dispFields.length > 0 ? (
                  <div className="px-4 py-2.5 bg-amber-50 border-b border-amber-100 flex-shrink-0">
                    <p className="text-[9px] text-amber-600 font-bold uppercase tracking-widest mb-1.5">Display-only field codes (map SQL columns to these below)</p>
                    <div className="flex flex-wrap gap-1">
                      {dispFields.map(f => (
                        <code key={f.column_code}
                          className="text-[10px] bg-white border border-amber-200 text-amber-800 px-1.5 py-0.5 rounded font-mono">
                          {f.column_code}
                        </code>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="px-4 py-2 bg-amber-50 border-b border-amber-100 flex-shrink-0">
                    <p className="text-[10px] text-amber-600">
                      No "Exclude from Save" fields yet — mark fields in the Field Configuration panel first.
                    </p>
                  </div>
                )
              })()}

              {/* Bind vars reference (collapsible) */}
              <div className={`px-4 border-b border-slate-100 bg-slate-50 flex-shrink-0 ${showSqlHelp ? 'py-3 space-y-2.5 overflow-y-auto max-h-56' : 'py-2'}`}>
                <button
                  type="button"
                  onClick={() => setShowSqlHelp(v => !v)}
                  className="w-full flex items-center justify-between text-[9px] text-slate-500 font-bold uppercase tracking-widest hover:text-slate-700"
                >
                  <span>How it works &amp; bind vars</span>
                  <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showSqlHelp ? 'rotate-180' : ''}`} />
                </button>
              {showSqlHelp && (<>
                <p className="text-[10px] text-slate-500 leading-relaxed">
                  Write a <code className="bg-slate-200 px-1 rounded text-[10px]">SELECT</code> query that returns extra values.
                  The system automatically injects variables (called <em>bind vars</em>) — use them in your <code className="bg-slate-200 px-1 rounded text-[10px]">WHERE</code> clause with a colon prefix.
                  Results are merged into the form and fill the <strong>Exclude from Save</strong> fields.
                </p>

                {/* Record */}
                <div>
                  <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest mb-1">Record</p>
                  <div className="space-y-1">
                    {[
                      { v: ':id',          w: 'New form',   d: 'The saved record\'s ID. Is null when form is still new (not saved yet).' },
                    ].map(r => (
                      <div key={r.v} className="flex gap-2 items-start">
                        <code className="shrink-0 text-[10px] bg-white border border-slate-200 text-amber-700 px-1.5 py-0.5 rounded font-mono">{r.v}</code>
                        <span className="text-[10px] text-slate-500 leading-tight">{r.d} <em className="text-slate-400">({r.w} → null)</em></span>
                      </div>
                    ))}
                    <div className="flex gap-2 items-start">
                      <code className="shrink-0 text-[10px] bg-white border border-slate-200 text-amber-700 px-1.5 py-0.5 rounded font-mono">:column_code</code>
                      <span className="text-[10px] text-slate-500 leading-tight">Any field code on this form — e.g. <code className="bg-slate-100 px-0.5 rounded">:department_id</code> injects the value the user selected for that field.</span>
                    </div>
                  </div>
                </div>

                {/* Logged-in user */}
                <div>
                  <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest mb-1">Logged-in user <span className="normal-case font-normal text-green-600">(always available — even on new forms)</span></p>
                  <div className="space-y-1">
                    {[
                      { v: ':user_id',    d: 'ID of the person currently logged in.' },
                      { v: ':entity_id',  d: 'The organisation entity the user belongs to.' },
                      { v: ':tenant_id',  d: 'The tenant (top-level group) of the user.' },
                      { v: ':branch_id',  d: 'The branch the user is assigned to. Use this to auto-fill branch details on new forms.' },
                    ].map(r => (
                      <div key={r.v} className="flex gap-2 items-start">
                        <code className="shrink-0 text-[10px] bg-white border border-slate-200 text-indigo-700 px-1.5 py-0.5 rounded font-mono">{r.v}</code>
                        <span className="text-[10px] text-slate-500 leading-tight">{r.d}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Workflow */}
                <div>
                  <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest mb-1">Workflow <span className="normal-case font-normal text-slate-400">(only if form is in a workflow)</span></p>
                  <div className="space-y-1">
                    <div className="flex gap-2 items-start">
                      <code className="shrink-0 text-[10px] bg-white border border-slate-200 text-purple-700 px-1.5 py-0.5 rounded font-mono">:workflow_code</code>
                      <span className="text-[10px] text-slate-500 leading-tight">The workflow code linked to this form (e.g. <code className="bg-slate-100 px-0.5 rounded">budget_approval</code>). Always set if the form has a workflow, null otherwise.</span>
                    </div>
                    <div className="flex gap-2 items-start">
                      <code className="shrink-0 text-[10px] bg-white border border-slate-200 text-purple-700 px-1.5 py-0.5 rounded font-mono">:workflow_history_id</code>
                      <span className="text-[10px] text-slate-500 leading-tight">
                        The <code className="bg-slate-100 px-0.5 rounded">id</code> of the <strong>latest action</strong> in the <code className="bg-slate-100 px-0.5 rounded">gen_workflow_history</code> table for this record.
                        Use it to join and read the last approver, remarks, stage, or action date.
                        Is <em>null</em> on new forms or if no workflow action has been taken yet.
                      </span>
                    </div>
                  </div>
                  {/* Workflow example */}
                  <div className="mt-2 bg-purple-50 border border-purple-100 rounded-lg p-2">
                    <p className="text-[9px] font-bold text-purple-700 uppercase tracking-widest mb-1">Example — show last approver &amp; remarks</p>
                    <pre className="text-[9px] font-mono text-purple-900 leading-relaxed whitespace-pre-wrap">{`SELECT h.action_by_name  AS last_approver,
       h.remarks         AS last_remarks,
       h.to_status       AS last_stage,
       h.action_at       AS approved_on
FROM gen_workflow_history h
WHERE h.id = :workflow_history_id`}</pre>
                    <p className="text-[9px] text-purple-600 mt-1.5">Fields like <code className="bg-purple-100 px-0.5 rounded">last_approver</code> must be marked <strong>Exclude from Save</strong> in Field Configuration so they are display-only.</p>
                  </div>
                </div>

                {/* Example */}
                <div className="bg-amber-50 border border-amber-100 rounded-lg p-2.5">
                  <p className="text-[9px] font-bold text-amber-700 uppercase tracking-widest mb-1">Example — auto-fill branch name on new form</p>
                  <pre className="text-[9px] font-mono text-amber-900 leading-relaxed whitespace-pre-wrap">{`SELECT b.branch_name, b.city
FROM branch_master b
WHERE b.branch_id = :branch_id`}</pre>
                  <p className="text-[9px] text-amber-600 mt-1.5">This runs even before the user saves, so <code className="bg-amber-100 px-0.5 rounded">branch_name</code> is pre-filled as soon as the form opens.</p>
                </div>
              </>)}
              </div>

              {/* Textarea */}
              <div className="p-3 min-h-0">
                <textarea
                  className="w-full min-h-[160px] font-mono text-xs text-slate-800 border border-slate-200 rounded-lg p-3 resize-y outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-100 transition-all leading-relaxed"
                  placeholder={"SELECT e.name, e.department\nFROM tb_demo_employee e\nWHERE e.id = :id"}
                  value={displaySqlValue}
                  onChange={e => { setDisplaySqlValue(e.target.value); setDetectedCols(null); setDetectError('') }}
                />
              </div>

              {/* Column → Field mapping */}
              <div className="px-3 pb-2 overflow-y-auto flex-1 min-h-0">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-[9px] text-slate-500 font-bold uppercase tracking-widest flex items-center gap-1.5">
                    <ArrowRight className="h-3 w-3" /> Map SQL columns → form fields
                  </p>
                  <button
                    onClick={handleDetectColumns}
                    disabled={detecting || !displaySqlValue.trim()}
                    className="flex items-center gap-1 text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 hover:bg-amber-100 px-2 py-1 rounded disabled:opacity-40"
                    title="Run the query (LIMIT 0) to read its real columns — needed for SELECT *"
                  >
                    {detecting ? <Loader2 className="h-3 w-3 animate-spin" /> : <Database className="h-3 w-3" />}
                    Detect columns
                  </button>
                </div>
                {usesSelectStar && !detectedCols && (
                  <p className="text-[10px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 mb-2 leading-relaxed">
                    <strong>SELECT *</strong> detected — column names can't be read from the text.
                    Click <strong>Detect columns</strong> to load the real columns from the database, then map them.
                  </p>
                )}
                {detectError && (
                  <p className="text-[10px] text-red-600 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5 mb-2">{detectError}</p>
                )}
                {detectedCols && (
                  <p className="text-[10px] text-emerald-600 mb-2">✓ {detectedCols.length} column{detectedCols.length !== 1 ? 's' : ''} read from database</p>
                )}
                {displaySqlColumns.length === 0 ? (
                  <p className="text-[11px] text-slate-400 border border-dashed border-slate-200 rounded-lg px-3 py-3 text-center">
                    Write a <code className="bg-slate-100 px-1 rounded">SELECT</code> above — its output columns appear here to map onto form fields.
                    Using <code className="bg-slate-100 px-1 rounded">SELECT *</code>? Click <strong>Detect columns</strong>.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {displaySqlColumns.map(sc => (
                      <div key={sc} className="flex items-center gap-2">
                        <code className="flex-shrink-0 w-[38%] truncate text-[11px] bg-amber-50 border border-amber-200 text-amber-800 px-2 py-1.5 rounded font-mono" title={sc}>
                          {sc}
                        </code>
                        <ArrowRight className="h-3 w-3 text-slate-300 flex-shrink-0" />
                        <select
                          className="flex-1 min-w-0 text-[11px] border border-slate-200 rounded px-2 py-1.5 outline-none focus:border-amber-400 bg-white"
                          value={displaySqlMapping[sc] || ''}
                          onChange={e => setDisplaySqlMapping(m => {
                            const next = { ...m }
                            if (e.target.value) next[sc] = e.target.value
                            else delete next[sc]
                            return next
                          })}
                        >
                          <option value="">— ignore —</option>
                          {(tableData?.columns || []).map(c => (
                            <option key={c.column_code} value={c.column_code}>
                              {c.column_label} ({c.column_code}){c.exclude_from_save ? ' • display-only' : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                    <p className="text-[10px] text-slate-400 mt-1.5 leading-relaxed">
                      Each SQL column feeds the chosen field on form load. Leave <em>ignore</em> to drop a column.
                      If nothing is mapped, columns fall back to matching field codes by name.
                    </p>
                  </div>
                )}
              </div>

              {/* Save footer */}
              <div className="px-4 py-3 border-t border-slate-200 flex-shrink-0 flex gap-2">
                <button
                  onClick={handleSaveDisplaySql}
                  disabled={displaySqlSaving}
                  className="flex-1 flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold text-white transition-colors disabled:opacity-50"
                  style={{ background: 'linear-gradient(135deg,#d97706,#b45309)' }}
                >
                  {displaySqlSaving
                    ? <Loader2 className="h-4 w-4 animate-spin" />
                    : <Save className="h-4 w-4" />}
                  {displaySqlSaving ? 'Saving…' : 'Save SQL'}
                </button>
                <button
                  onClick={() => setDisplaySqlValue('')}
                  className="px-3 py-2 rounded-lg text-sm text-slate-500 border border-slate-200 hover:bg-slate-50 transition-colors"
                  title="Clear SQL"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* AI panel */}
            <DisplaySqlAiPanel
              tableCode={tableCode}
              currentSql={displaySqlValue}
              onInsert={sql => setDisplaySqlValue(sql)}
              onClose={() => setShowDisplaySql(false)}
            />
          </div>
        </div>
      )}

      {/* ── Backend-only Confirmation Modal ────────────────────────────────── */}
      {confirmBackendOnly && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-xl shadow-xl p-6 max-w-sm w-full mx-4">
            <div className="flex items-start justify-between mb-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-full bg-amber-50 border border-amber-200 flex items-center justify-center flex-shrink-0">
                  <EyeOff className="h-5 w-5 text-amber-600" />
                </div>
                <div>
                  <h3 className="font-semibold text-slate-800 text-sm">
                    {tableData?.is_backend_only ? 'Restore Full Form?' : 'Mark as Backend Only?'}
                  </h3>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    {tableData?.is_backend_only
                      ? 'This will restore the form UI and API router. Regenerate after confirming to apply changes.'
                      : 'The database table will still be created, but no form UI or API router will be generated. Regenerate after confirming to apply changes.'}
                  </p>
                </div>
              </div>
              <button onClick={() => setConfirmBackendOnly(false)} className="text-slate-400 hover:text-slate-600 ml-2 flex-shrink-0">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex gap-2 justify-end">
              <button
                onClick={() => setConfirmBackendOnly(false)}
                className="px-4 py-1.5 text-sm text-slate-600 hover:text-slate-800 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={doToggleBackendOnly}
                className="px-4 py-1.5 text-sm bg-amber-500 hover:bg-amber-600 text-white rounded-lg font-medium transition-colors"
              >
                {tableData?.is_backend_only ? 'Restore Full Form' : 'Mark Backend Only'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ─── Sort Fields Modal ────────────────────────────────────────────────────────

function SortFieldsModal({ sectionName, fields, onApply, onCancel }) {
  const [nums, setNums] = useState<any>(() =>
    Object.fromEntries(fields.map((f, i) => [f.id, i + 1]))
  )

  const preview = [...fields].sort((a, b) => (nums[a.id] || 0) - (nums[b.id] || 0))

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm flex flex-col max-h-[85vh]">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div>
            <p className="font-semibold text-slate-800">Sort Fields</p>
            <p className="text-xs text-slate-400 mt-0.5">{sectionName} — assign numbers to reorder</p>
          </div>
          <button onClick={onCancel} className="p-1 text-slate-400 hover:text-slate-600 rounded">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="overflow-y-auto flex-1 divide-y divide-slate-100 px-4 py-1">
          {preview.map((f, i) => (
            <div key={f.id} className="flex items-center gap-3 py-2.5">
              <input
                type="number"
                min={1}
                value={nums[f.id] ?? ''}
                onChange={e => setNums(prev => ({ ...prev, [f.id]: Number(e.target.value) || 0 }))}
                className="w-14 border border-slate-200 rounded-md text-sm text-center font-mono py-1 px-1 focus:outline-none focus:border-indigo-400"
              />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-slate-700 truncate">{f.column_label || f.column_code}</p>
                <p className="text-[11px] text-slate-400 font-mono">{f.column_code}</p>
              </div>
              <span className="text-xs text-slate-300 font-mono">#{i + 1}</span>
            </div>
          ))}
        </div>
        <div className="px-5 py-4 border-t border-slate-200 flex gap-2 justify-end">
          <button onClick={onCancel} className="px-3 py-1.5 text-sm text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50">Cancel</button>
          <button
            onClick={() => onApply(preview.map(f => f.id))}
            className="px-3 py-1.5 text-sm bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 flex items-center gap-1.5"
          >
            <Check className="h-3.5 w-3.5" /> Apply Order
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Section Delete Confirmation Modal ────────────────────────────────────────

function SectionDeleteModal({ sectionName, fieldCount, otherSections, onMoveFields, onDeleteWithFields, onCancel }) {
  const [mode, setMode] = useState('move')
  const [target, setTarget] = useState(otherSections[0] || '')

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm">
        <div className="px-5 py-4 border-b border-slate-200">
          <h3 className="font-semibold text-slate-800">Delete section &ldquo;{sectionName}&rdquo;</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            This section has <strong>{fieldCount}</strong> field{fieldCount !== 1 ? 's' : ''}.
          </p>
        </div>

        <div className="px-5 py-4 space-y-3">
          {/* Option A: move fields, keep them */}
          <label className={`flex items-start gap-3 p-3 rounded-lg border-2 cursor-pointer transition-colors ${
            mode === 'move' ? 'border-indigo-400 bg-indigo-50' : 'border-slate-200 hover:border-slate-300'
          }`}>
            <input type="radio" checked={mode === 'move'} onChange={() => setMode('move')}
              className="mt-0.5 h-4 w-4 text-indigo-600" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-slate-800">Delete section only</p>
              <p className="text-xs text-slate-500 mt-0.5">Keep the fields — move them to another section</p>
              {mode === 'move' && otherSections.length > 0 && (
                <select
                  value={target}
                  onChange={e => setTarget(e.target.value)}
                  onClick={e => e.stopPropagation()}
                  className="mt-2 input text-sm w-full"
                >
                  {otherSections.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              )}
              {mode === 'move' && otherSections.length === 0 && (
                <p className="text-xs text-amber-600 mt-1">No other sections to move fields into.</p>
              )}
            </div>
          </label>

          {/* Option B: delete section + all fields */}
          <label className={`flex items-start gap-3 p-3 rounded-lg border-2 cursor-pointer transition-colors ${
            mode === 'delete' ? 'border-red-400 bg-red-50' : 'border-slate-200 hover:border-slate-300'
          }`}>
            <input type="radio" checked={mode === 'delete'} onChange={() => setMode('delete')}
              className="mt-0.5 h-4 w-4 text-red-600" />
            <div>
              <p className="text-sm font-medium text-slate-800">Delete section and all fields</p>
              <p className="text-xs text-slate-500 mt-0.5">
                Permanently removes all {fieldCount} field{fieldCount !== 1 ? 's' : ''} from the database
              </p>
            </div>
          </label>
        </div>

        <div className="px-5 py-4 border-t border-slate-200 flex gap-2 justify-end">
          <button onClick={onCancel} className="btn-secondary text-sm">Cancel</button>
          <button
            onClick={() => mode === 'move' ? onMoveFields(target) : onDeleteWithFields()}
            disabled={mode === 'move' && !target}
            className={`px-4 py-2 rounded-lg text-sm font-medium text-white transition-colors disabled:opacity-50 ${
              mode === 'delete' ? 'bg-red-600 hover:bg-red-700' : 'bg-indigo-600 hover:bg-indigo-700'
            }`}
          >
            {mode === 'delete' ? 'Delete Section + Fields' : 'Confirm'}
          </button>
        </div>
      </div>
    </div>
  )
}
