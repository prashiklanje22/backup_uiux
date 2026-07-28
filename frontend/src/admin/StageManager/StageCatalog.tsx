import { useState, useEffect, useCallback } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Plus, Pencil, Trash2, Lock, Loader2, X,
  GripVertical, ArrowUp, ArrowDown, Save,
  CheckCircle, XCircle, AlertCircle,
} from 'lucide-react';
import client from '../../core/api/client';
import TourButton from '../TourButton'

// ─── Toast ────────────────────────────────────────────────────────────────────
function useToast(): any {
  const [toasts, setToasts] = useState<any[]>([])
  const show = useCallback((message, type = 'success', duration = 4000) => {
    const id = Date.now() + Math.random()
    setToasts(prev => [...prev, { id, message, type }])
    if (duration > 0) setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), duration)
  }, [])
  const remove = useCallback((id) => setToasts(prev => prev.filter(t => t.id !== id)), [])
  return { toasts, show, remove }
}
function ToastContainer({ toasts, onRemove }) {
  if (!toasts.length) return null
  return (
    <div className="fixed top-4 right-4 z-50 flex flex-col gap-2 pointer-events-none" style={{ minWidth: 300 }}>
      {toasts.map(t => (
        <div key={t.id}
          className={`flex items-start gap-3 px-4 py-3 rounded-xl shadow-lg border pointer-events-auto
            ${t.type === 'success' ? 'bg-green-50  border-green-200' :
              t.type === 'error'   ? 'bg-red-50    border-red-200'   :
              t.type === 'warning' ? 'bg-amber-50  border-amber-200' :
                                     'bg-blue-50   border-blue-200'  }`}>
          {t.type === 'success' && <CheckCircle className="h-4 w-4 text-green-600 flex-shrink-0 mt-0.5" />}
          {t.type === 'error'   && <XCircle     className="h-4 w-4 text-red-600   flex-shrink-0 mt-0.5" />}
          {t.type === 'warning' && <AlertCircle className="h-4 w-4 text-amber-600 flex-shrink-0 mt-0.5" />}
          {t.type === 'info'    && <AlertCircle className="h-4 w-4 text-blue-600  flex-shrink-0 mt-0.5" />}
          <p className={`text-sm font-medium flex-1
            ${t.type === 'success' ? 'text-green-800' :
              t.type === 'error'   ? 'text-red-800'   :
              t.type === 'warning' ? 'text-amber-800' :
                                     'text-blue-800'  }`}>
            {t.message}
          </p>
          <button onClick={() => onRemove(t.id)} className="text-slate-400 hover:text-slate-600 flex-shrink-0">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  )
}

// ─── Color config ────────────────────────────────────────────────────────────

const PREDEFINED_COLORS = [
  { label: 'Blue',   value: 'bg-blue-100 text-blue-700 border-blue-300' },
  { label: 'Green',  value: 'bg-green-100 text-green-700 border-green-300' },
  { label: 'Indigo', value: 'bg-indigo-100 text-indigo-700 border-indigo-300' },
  { label: 'Amber',  value: 'bg-amber-100 text-amber-700 border-amber-300' },
  { label: 'Red',    value: 'bg-red-100 text-red-700 border-red-300' },
  { label: 'Slate',  value: 'bg-slate-100 text-slate-700 border-slate-300' },
];

const SWATCH_BG_MAP = {
  'bg-blue-100 text-blue-700 border-blue-300':      'bg-blue-400',
  'bg-green-100 text-green-700 border-green-300':   'bg-green-400',
  'bg-indigo-100 text-indigo-700 border-indigo-300':'bg-indigo-400',
  'bg-amber-100 text-amber-700 border-amber-300':   'bg-amber-400',
  'bg-red-100 text-red-700 border-red-300':         'bg-red-400',
  'bg-slate-100 text-slate-700 border-slate-300':   'bg-slate-400',
};

const EMPTY_FORM = { code: '', name: '', color: PREDEFINED_COLORS[0].value, order_index: 0 }

// Prepend 'stage_' to stage name for display
const stageLabel = (name) => name ? `stage_${name}` : '';

// ─── Sub-components ──────────────────────────────────────────────────────────

function ColorSwatch({ color, selected, onClick }) {
  const bg = SWATCH_BG_MAP[color.value] ?? 'bg-gray-300';
  return (
    <button type="button" title={color.label} onClick={() => onClick(color.value)}
      className={`w-7 h-7 rounded-full border-2 transition-all ${bg}
        ${selected ? 'border-indigo-600 scale-110 shadow' : 'border-transparent hover:border-slate-400'}`}
    />
  );
}

function ColorBadge({ colorClass, label }) {
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${colorClass}`}>
      {label}
    </span>
  );
}

function StageModal({ mode, initial, onClose, onSave, saving }) {
  const isEdit = mode === 'edit';
  const [form, setForm] = useState(initial ?? EMPTY_FORM);
  const [errors, setErrors] = useState<any>({});

  function validate() {
    const e: any = {};
    if (!isEdit && !form.code.trim()) e.code = 'Stage code is required.';
    if (!isEdit && !/^[A-Z0-9_]+$/.test(form.code))
      e.code = 'Only uppercase letters, digits, and underscores.';
    if (!form.name.trim()) e.name = 'Stage name is required.';
    return e;
  }

  function handleSubmit(e) {
    e.preventDefault();
    const e2 = validate();
    if (Object.keys(e2).length) { setErrors(e2); return; }
    onSave(form);
  }

  function set(field, val) {
    setForm(f => ({ ...f, [field]: val }));
    setErrors(er => { const n = { ...er }; delete n[field]; return n; });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-md">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-800">{isEdit ? 'Edit Stage' : 'New Stage'}</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600"><X size={18} /></button>
        </div>
        <form onSubmit={handleSubmit} className="px-5 py-5 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Stage Code</label>
            {isEdit ? (
              <div className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-slate-50 text-slate-500 select-none">
                {form.code}
              </div>
            ) : (
              <>
                <input className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="e.g. BUDGET_REVIEW" value={form.code}
                  onChange={e => set('code', e.target.value.toUpperCase())} maxLength={60} />
                {errors.code && <p className="mt-1 text-xs text-red-500">{errors.code}</p>}
              </>
            )}
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Stage Name</label>
            <input className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              placeholder="e.g. Budget Review" value={form.name}
              onChange={e => set('name', e.target.value)} maxLength={120} />
            {errors.name && <p className="mt-1 text-xs text-red-500">{errors.name}</p>}
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-2">Color</label>
            <div className="flex items-center gap-3">
              {PREDEFINED_COLORS.map(c => (
                <ColorSwatch key={c.value} color={c} selected={form.color === c.value} onClick={val => set('color', val)} />
              ))}
            </div>
            <div className="mt-2">
              <ColorBadge colorClass={form.color} label={PREDEFINED_COLORS.find(c => c.value === form.color)?.label ?? 'Custom'} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose}
              className="border border-slate-200 text-slate-700 hover:bg-slate-50 px-3 py-2 rounded-lg text-sm font-medium">
              Cancel
            </button>
            <button type="submit" disabled={saving}
              className="bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-2 rounded-lg text-sm font-medium flex items-center gap-1.5 disabled:opacity-60">
              {saving && <Loader2 size={14} className="animate-spin" />}
              {isEdit ? 'Save Changes' : 'Create Stage'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function StageCatalog() {
  const queryClient = useQueryClient();
  const [modal, setModal]             = useState<any>(null);
  const [deleteTarget, setDeleteTarget] = useState<any>(null);

  // Local ordered list for drag-and-drop / arrow reordering
  const [localOrder, setLocalOrder] = useState<any[]>([]);
  const [dirty, setDirty]           = useState(false);

  // Drag state
  const [dragging, setDragging] = useState<any>(null);   // index being dragged
  const [dragOver, setDragOver] = useState<any>(null);   // index being hovered
  const { toasts, show: toast, remove: removeToast } = useToast()

  // ── Queries ──
  const { data: stages = [], isLoading, isError } = useQuery({
    queryKey: ['stage-catalog'],
    queryFn: () => client.get('/admin/stages').then(r => r.data),
  });

  // Sync local order from server whenever stages refreshes (and no unsaved changes)
  useEffect(() => {
    if (dirty) return;   // don't overwrite while user is reordering
    setLocalOrder([...stages].sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0)));
  }, [stages]);           // eslint-disable-line react-hooks/exhaustive-deps

  // ── Mutations ──
  const onCreate = useMutation({
    mutationFn: (payload: any) => client.post('/admin/stages', payload),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['stage-catalog'] }); setModal(null); toast('Stage created successfully', 'success') },
    onError: (err: any) => toast(err?.response?.data?.detail ?? 'Failed to create stage.', 'error'),
  });

  const onEdit = useMutation({
    mutationFn: ({ code, payload }: any) => client.put(`/admin/stages/${code}`, payload),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['stage-catalog'] }); setModal(null); toast('Stage updated successfully', 'success') },
    onError: (err: any) => toast(err?.response?.data?.detail ?? 'Failed to update stage.', 'error'),
  });

  const onDelete = useMutation({
    mutationFn: code => client.delete(`/admin/stages/${code}`),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['stage-catalog'] }); setDeleteTarget(null); toast('Stage deleted', 'success') },
    onError: (err: any) => toast(err?.response?.data?.detail ?? 'Failed to delete stage.', 'error'),
  });

  const saveOrder = useMutation({
    mutationFn: () => {
      const items = localOrder.map((s, i) => ({
        stage_code:  s.stage_code,
        order_index: (i + 1) * 10,   // 10, 20, 30 …
      }));
      return client.put('/admin/stages/reorder', items);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['stage-catalog'] });
      setDirty(false);
      toast('Stage order saved', 'success');
    },
    onError: (err: any) => toast(err?.response?.data?.detail ?? 'Failed to save order.', 'error'),
  });

  // ── Handlers ──
  function handleSave(form) {
    if (modal.mode === 'create') {
      onCreate.mutate({ stage_code: form.code, stage_name: form.name, stage_color: form.color, order_index: localOrder.length * 10 + 10 });
    } else {
      onEdit.mutate({ code: modal.stage.stage_code, payload: { stage_name: form.name, stage_color: form.color } });
    }
  }

  // Arrow buttons
  function moveUp(idx) {
    if (idx === 0) return;
    const next = [...localOrder];
    [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
    setLocalOrder(next);
    setDirty(true);
  }

  function moveDown(idx) {
    if (idx === localOrder.length - 1) return;
    const next = [...localOrder];
    [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
    setLocalOrder(next);
    setDirty(true);
  }

  // Drag handlers
  function handleDragStart(e, idx) {
    setDragging(idx);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', idx); // required for Firefox
  }

  function handleDragOver(e, idx) {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (idx !== dragging) setDragOver(idx);
  }

  function handleDrop(e, idx) {
    e.preventDefault();
    if (dragging === null || dragging === idx) { resetDrag(); return; }
    const next = [...localOrder];
    const [moved] = next.splice(dragging, 1);
    next.splice(idx, 0, moved);
    setLocalOrder(next);
    setDirty(true);
    resetDrag();
  }

  function resetDrag() { setDragging(null); setDragOver(null); }

  const saving = onCreate.isPending || onEdit.isPending;

  return (
    <div className="p-6 space-y-5">

      {/* ── Header ── */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-800">Stage Catalog</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Manage workflow stages · drag rows or use ▲▼ to reorder · click Save Order to apply
          </p>
        </div>
        <div className="flex items-center gap-2">
          <TourButton pageKey="stages" />
          {/* Save Order — only visible when there are unsaved reorder changes */}
          {dirty && (
            <button
              onClick={() => saveOrder.mutate()}
              disabled={saveOrder.isPending}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold bg-green-600 hover:bg-green-700 text-white transition-colors disabled:opacity-60"
            >
              {saveOrder.isPending
                ? <Loader2 size={14} className="animate-spin" />
                : <Save size={14} />
              }
              Save Order
            </button>
          )}
          {dirty && (
            <button
              onClick={() => {
                setLocalOrder([...stages].sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0)));
                setDirty(false);
              }}
              className="px-3 py-2 rounded-lg text-sm font-medium text-slate-500 border border-slate-200 hover:bg-slate-50"
            >
              Discard
            </button>
          )}
          <button
            onClick={() => { setModal({ mode: 'create' }); }}
            className="bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-2 rounded-lg text-sm font-medium flex items-center gap-1.5"
          >
            <Plus size={15} /> New Stage
          </button>
        </div>
      </div>

      {/* ── Reorder hint banner (shown when changes are pending) ── */}
      {dirty && (
        <div className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 text-xs font-medium">
          <Save size={13} />
          You have unsaved sequence changes — click <strong className="mx-1">Save Order</strong> to apply them.
        </div>
      )}

      {/* ── Table ── */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        {isLoading ? (
          <div className="flex items-center justify-center py-16 text-slate-400 gap-2">
            <Loader2 size={18} className="animate-spin" /><span className="text-sm">Loading stages…</span>
          </div>
        ) : isError ? (
          <div className="py-16 text-center text-sm text-red-500">Failed to load stages. Check network or backend.</div>
        ) : localOrder.length === 0 ? (
          <div className="py-16 text-center text-sm text-slate-400">No stages yet. Click "New Stage" to add one.</div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-left">
                {/* Drag handle col */}
                <th className="pl-3 pr-1 py-3 w-8" />
                <th className="px-2 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide w-10">#</th>
                <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Stage</th>
                <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Color</th>
                <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Type</th>
                {/* Reorder col */}
                <th className="px-2 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide text-center w-20">Order</th>
                <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {localOrder.map((stage, idx) => {
                const isDragging = dragging === idx;
                const isDropTarget = dragOver === idx && dragging !== null && dragging !== idx;

                return (
                  <tr
                    key={stage.stage_code}
                    draggable
                    onDragStart={e => handleDragStart(e, idx)}
                    onDragOver={e => handleDragOver(e, idx)}
                    onDrop={e => handleDrop(e, idx)}
                    onDragEnd={resetDrag}
                    className={`
                      border-b border-slate-100 transition-all
                      ${isDragging  ? 'opacity-40 bg-indigo-50' : 'hover:bg-slate-50'}
                      ${isDropTarget ? 'border-t-2 border-t-indigo-500' : ''}
                    `}
                  >
                    {/* Drag handle */}
                    <td className="pl-3 pr-1 py-3 cursor-grab active:cursor-grabbing text-slate-300 hover:text-slate-500">
                      <GripVertical size={16} />
                    </td>

                    {/* Position number */}
                    <td className="px-2 py-3">
                      <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold
                        ${dirty ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-500'}`}>
                        {idx + 1}
                      </span>
                    </td>

                    {/* Stage name + code */}
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-800 leading-tight">{stageLabel(stage.stage_name)}</p>
                      <code className="text-[10px] text-slate-400 font-mono">{stage.stage_code}</code>
                    </td>

                    {/* Color badge */}
                    <td className="px-4 py-3">
                      <ColorBadge colorClass={stage.stage_color}
                        label={PREDEFINED_COLORS.find(c => c.value === stage.stage_color)?.label ?? 'Custom'} />
                    </td>

                    {/* System / Custom */}
                    <td className="px-4 py-3">
                      {stage.is_system ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-violet-100 text-violet-700 border border-violet-200">
                          <Lock size={10} /> System
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                          Custom
                        </span>
                      )}
                    </td>

                    {/* ▲ ▼ arrow buttons */}
                    <td className="px-2 py-3 text-center">
                      <div className="flex items-center justify-center gap-0.5">
                        <button
                          onClick={() => moveUp(idx)}
                          disabled={idx === 0}
                          title="Move up"
                          className={`p-1 rounded transition-colors
                            ${idx === 0
                              ? 'text-slate-200 cursor-not-allowed'
                              : 'text-slate-400 hover:text-indigo-600 hover:bg-indigo-50'}`}
                        >
                          <ArrowUp size={14} />
                        </button>
                        <button
                          onClick={() => moveDown(idx)}
                          disabled={idx === localOrder.length - 1}
                          title="Move down"
                          className={`p-1 rounded transition-colors
                            ${idx === localOrder.length - 1
                              ? 'text-slate-200 cursor-not-allowed'
                              : 'text-slate-400 hover:text-indigo-600 hover:bg-indigo-50'}`}
                        >
                          <ArrowDown size={14} />
                        </button>
                      </div>
                    </td>

                    {/* Edit / Delete */}
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => { setModal({ mode: 'edit', stage }); }}
                          className="p-1.5 rounded-md text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors"
                          title="Edit stage"
                        >
                          <Pencil size={14} />
                        </button>
                        {stage.is_system ? (
                          <span title="System stage — cannot delete"
                            className="p-1.5 rounded-md text-slate-200 cursor-not-allowed">
                            <Trash2 size={14} />
                          </span>
                        ) : (
                          <button
                            onClick={() => { setDeleteTarget(stage); }}
                            className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                            title="Delete stage"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* ── Create / Edit Modal ── */}
      {modal && (
        <StageModal
          mode={modal.mode}
          initial={
            modal.mode === 'edit'
              ? { code: modal.stage.stage_code, name: modal.stage.stage_name, color: modal.stage.stage_color ?? PREDEFINED_COLORS[0].value, order_index: modal.stage.order_index ?? 0  }
              : EMPTY_FORM
          }
          onClose={() => { setModal(null); }}
          onSave={handleSave}
          saving={saving}
        />
      )}

      {/* ── Delete confirmation ── */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-sm">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-800">Delete Stage</h2>
              <button onClick={() => setDeleteTarget(null)} className="text-slate-400 hover:text-slate-600"><X size={18} /></button>
            </div>
            <div className="px-5 py-5 space-y-3">
              <p className="text-sm text-slate-600">
                Are you sure you want to delete{' '}
                <span className="font-semibold text-slate-800">{stageLabel(deleteTarget.stage_name)}</span>?
                This cannot be undone.
              </p>
              <div className="flex justify-end gap-2 pt-1">
                <button onClick={() => { setDeleteTarget(null); }}
                  className="border border-slate-200 text-slate-700 hover:bg-slate-50 px-3 py-2 rounded-lg text-sm font-medium">
                  Cancel
                </button>
                <button onClick={() => onDelete.mutate(deleteTarget.stage_code)} disabled={onDelete.isPending}
                  className="bg-red-600 hover:bg-red-700 text-white px-3 py-2 rounded-lg text-sm font-medium flex items-center gap-1.5 disabled:opacity-60">
                  {onDelete.isPending && <Loader2 size={14} className="animate-spin" />}
                  Delete
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  );
}
