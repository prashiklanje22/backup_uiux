import React, { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Shield, Loader2, CheckCircle, Info, Eye, FilePlus, Edit2, Trash2, BadgeCheck, Download } from 'lucide-react'
import { permissionsApi } from '../../core/api/workflowAdminApi'
import { adminApi } from '../../core/api/adminApi'

// ─── Permission columns ───────────────────────────────────────────────────────

const PERM_COLS = [
  { key: 'can_view',    label: 'View',    icon: Eye },
  { key: 'can_create',  label: 'Create',  icon: FilePlus },
  { key: 'can_edit',    label: 'Edit',    icon: Edit2 },
  { key: 'can_delete',  label: 'Delete',  icon: Trash2 },
  { key: 'can_approve', label: 'Approve', icon: BadgeCheck },
  { key: 'can_export',  label: 'Export',  icon: Download },
]

const ROLE_DESCRIPTIONS = {
  ADMIN:             'Full system access — all permissions are always granted.',
  BUDGET_MAKER:      'Creates and submits budget entries for review.',
  BUDGET_CHECKER:    'Reviews and verifies budget entries before approval.',
  BUDGET_APPROVER:   'Final approver for budget entries.',
  SANCTION_MAKER:    'Creates and submits sanction orders.',
  SANCTION_APPROVER: 'Approves or rejects sanction orders.',
}

// ─── Single checkbox cell ────────────────────────────────────────────────────

function PermCell({ value, isAdmin, isPending, onToggle }) {
  if (isAdmin) {
    return (
      <td className="px-3 py-2.5 text-center">
        <CheckCircle className="h-4 w-4 text-green-500 mx-auto" />
      </td>
    )
  }
  return (
    <td className="px-3 py-2.5 text-center">
      <button
        onClick={onToggle}
        disabled={isPending}
        className={`inline-flex items-center justify-center h-5 w-5 rounded border-2 transition-all
          ${value
            ? 'bg-indigo-600 border-indigo-600 text-white hover:bg-indigo-700'
            : 'bg-white border-slate-300 hover:border-indigo-400'
          } ${isPending ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
        title={value ? 'Revoke permission' : 'Grant permission'}
      >
        {isPending ? (
          <Loader2 className="h-3 w-3 animate-spin" />
        ) : value ? (
          <svg className="h-3 w-3" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2.5">
            <path d="M2 6l3 3 5-5" />
          </svg>
        ) : null}
      </button>
    </td>
  )
}

// ─── Matrix for one role ──────────────────────────────────────────────────────

function RoleMatrix({ roleCode, allForms, matrixData }) {
  const qc = useQueryClient()
  const isAdmin = roleCode === 'ADMIN'
  const [pending, setPending] = useState(new Set())

  // Permissions for this role: { form_code: {can_view, can_create, ...} }
  const rolePerms = matrixData?.[roleCode] ?? {}

  const mutation = useMutation({
    mutationFn: (payload: any) => permissionsApi.setPermission(payload),
    onMutate: ({ form_code, field }) => {
      setPending(p => new Set([...p, `${form_code}:${field}`]))
    },
    onSettled: (_, __, { form_code, field }) => {
      setPending(p => { const n = new Set(p); n.delete(`${form_code}:${field}`); return n })
      qc.invalidateQueries({ queryKey: ['permissions-matrix'] })
    },
    onError: (e: any) => alert(e.response?.data?.detail || 'Update failed'),
  })

  const handleToggle = (formCode, field) => {
    if (isAdmin) return
    // Build the full permission object for this role+form with the toggled field
    const current = rolePerms[formCode] ?? {}
    const newPerms = {
      role_code:   roleCode,
      form_code:   formCode,
      can_view:    current.can_view    ?? false,
      can_create:  current.can_create  ?? false,
      can_edit:    current.can_edit    ?? false,
      can_delete:  current.can_delete  ?? false,
      can_approve: current.can_approve ?? false,
      can_export:  current.can_export  ?? false,
      [field]: !current[field],       // toggle the clicked field
    }
    mutation.mutate({ ...newPerms, field })
  }

  // Group forms by module
  const grouped: any = {}
  allForms.forEach(t => {
    const mod = t.module_code || 'OTHER'
    if (!grouped[mod]) grouped[mod] = []
    grouped[mod].push(t)
  })

  if (allForms.length === 0) {
    return (
      <div className="p-10 text-center text-slate-400 text-sm">
        No forms generated yet. Use Table Designer to create forms.
      </div>
    )
  }

  return (
    <div className="overflow-x-auto">
      <table className="min-w-full">
        <thead>
          <tr className="bg-slate-50 border-b border-slate-200">
            <th className="px-4 py-2.5 text-xs font-semibold text-slate-500 text-left w-64">Form</th>
            {PERM_COLS.map(col => (
              <th key={col.key} className="px-3 py-2.5 text-center">
                <div className="flex flex-col items-center gap-0.5">
                  <col.icon className="h-3.5 w-3.5 text-slate-400" />
                  <span className="text-xs font-semibold text-slate-500">{col.label}</span>
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {Object.entries(grouped).map(([moduleName, forms], gi) => (
            <React.Fragment key={`grp-${gi}-${moduleName}`}>
              {/* Module header */}
              <tr className="bg-slate-100">
                <td colSpan={PERM_COLS.length + 1} className="px-4 py-2">
                  <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    {moduleName}
                  </span>
                </td>
              </tr>
              {(forms as any[]).map((form: any) => {
                const fp = rolePerms[form.table_code] ?? {}
                return (
                  <tr key={form.table_code} className={`hover:bg-slate-50 ${isAdmin ? 'opacity-75' : ''}`}>
                    <td className="px-4 py-2.5">
                      <p className="text-sm text-slate-800">{form.display_name}</p>
                      <p className="font-mono text-xs text-slate-400">{form.table_code}</p>
                    </td>
                    {PERM_COLS.map(col => (
                      <PermCell
                        key={col.key}
                        value={isAdmin || !!fp[col.key]}
                        isAdmin={isAdmin}
                        isPending={pending.has(`${form.table_code}:${col.key}`)}
                        onToggle={() => handleToggle(form.table_code, col.key)}
                      />
                    ))}
                  </tr>
                )
              })}
            </React.Fragment>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// ─── Main ────────────────────────────────────────────────────────────────────

export default function PermissionsAdmin() {
  const [selectedRole, setSelectedRole] = useState('BUDGET_MAKER')

  const { data: rolesData }  = useQuery({ queryKey: ['permissions-roles'],  queryFn: permissionsApi.getRoles })
  const { data: matrixData, isLoading: matrixLoading } = useQuery({ queryKey: ['permissions-matrix'], queryFn: permissionsApi.getMatrix })
  const { data: allTables = [], isLoading: tablesLoading } = useQuery({ queryKey: ['admin-tables'], queryFn: adminApi.listTables })

  // roles is always an array of {role_code, role_name} objects
  // fall back to hardcoded list while loading
  const roleObjects = rolesData ?? [
    { role_code: 'ADMIN',             role_name: 'Administrator' },
    { role_code: 'BUDGET_MAKER',      role_name: 'Budget Maker' },
    { role_code: 'BUDGET_CHECKER',    role_name: 'Budget Checker' },
    { role_code: 'BUDGET_APPROVER',   role_name: 'Budget Approver' },
    { role_code: 'SANCTION_MAKER',    role_name: 'Sanction Maker' },
    { role_code: 'SANCTION_APPROVER', role_name: 'Sanction Approver' },
  ]

  // Only show generated forms in the matrix
  const generatedForms = allTables.filter(t => t.is_generated)
  const isLoading = matrixLoading || tablesLoading

  return (
    <div className="p-6">
      <div className="mb-6">
        <div className="flex items-center gap-2 mb-1">
          <Shield className="h-5 w-5 text-indigo-600" />
          <h1 className="text-xl font-bold text-slate-900">Permissions Admin</h1>
        </div>
        <p className="text-sm text-slate-500">
          Grant or revoke form-level permissions per role. Changes take effect immediately.
        </p>
      </div>

      {/* Role selector tabs */}
      <div className="flex flex-wrap gap-2 mb-5">
        {roleObjects.map(role => {
          const isSelected = selectedRole === role.role_code
          const isAdmin    = role.role_code === 'ADMIN'
          return (
            <button
              key={role.role_code}
              onClick={() => setSelectedRole(role.role_code)}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-all border ${
                isSelected
                  ? isAdmin
                    ? 'bg-red-600 text-white border-red-600 shadow-sm'
                    : 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                  : isAdmin
                    ? 'bg-white text-red-600 border-red-200 hover:bg-red-50'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {isAdmin && <span className="mr-1">★</span>}
              {role.role_name}
            </button>
          )
        })}
      </div>

      {/* Role info banner */}
      <div className={`card mb-4 px-4 py-3 flex items-start gap-3 ${
        selectedRole === 'ADMIN' ? 'bg-red-50 border-red-200' : 'bg-indigo-50 border-indigo-200'
      }`}>
        <Info className={`h-4 w-4 mt-0.5 flex-shrink-0 ${selectedRole === 'ADMIN' ? 'text-red-500' : 'text-indigo-500'}`} />
        <div>
          <p className={`text-sm font-semibold ${selectedRole === 'ADMIN' ? 'text-red-800' : 'text-indigo-800'}`}>
            Permissions for: {roleObjects.find(r => r.role_code === selectedRole)?.role_name ?? selectedRole}
          </p>
          <p className={`text-xs mt-0.5 ${selectedRole === 'ADMIN' ? 'text-red-600' : 'text-indigo-600'}`}>
            {ROLE_DESCRIPTIONS[selectedRole] ?? `Configure what the ${selectedRole} role can do.`}
          </p>
        </div>
      </div>

      {/* Matrix */}
      <div className="card overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-800">Form Permissions Matrix</h2>
          {selectedRole === 'ADMIN' && (
            <span className="text-xs bg-red-50 text-red-600 px-2 py-0.5 rounded-full border border-red-200">
              Read-only — Admin always has full access
            </span>
          )}
        </div>

        {isLoading ? (
          <div className="p-10 flex items-center justify-center gap-2 text-slate-400">
            <Loader2 className="h-5 w-5 animate-spin" /> Loading…
          </div>
        ) : (
          <RoleMatrix
            key={selectedRole}
            roleCode={selectedRole}
            allForms={generatedForms}
            matrixData={matrixData ?? {}}
          />
        )}
      </div>

      {/* Legend */}
      <div className="mt-6 card p-5">
        <h3 className="text-sm font-semibold text-slate-700 mb-3">Permission Types</h3>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          {PERM_COLS.map(col => (
            <div key={col.key} className="flex items-center gap-2">
              <col.icon className="h-4 w-4 text-indigo-500 flex-shrink-0" />
              <div>
                <p className="text-xs font-semibold text-slate-700">{col.label}</p>
                <p className="text-xs text-slate-400">
                  {col.key === 'can_view'    && 'See records in list and form'}
                  {col.key === 'can_create'  && 'Create new records'}
                  {col.key === 'can_edit'    && 'Edit DRAFT and RETURNED records'}
                  {col.key === 'can_delete'  && 'Delete DRAFT records'}
                  {col.key === 'can_approve' && 'Approve / reject workflow actions'}
                  {col.key === 'can_export'  && 'Export records to CSV / PDF'}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
