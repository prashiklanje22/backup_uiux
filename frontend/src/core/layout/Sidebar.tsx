import React, { useState } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  LayoutDashboard, Settings, ChevronDown, ChevronRight, ChevronLeft, FileText,
  BarChart2, Inbox, FolderPlus, FolderOpen,
  Sparkles, LogOut, FileCode2, Shield,
} from 'lucide-react'
import { useAuth } from '../auth/AuthContext'
import { useI18n } from '../i18n'
import { adminApi } from '../api/adminApi'
import { formWorkflowApi } from '../api/moduleApi'
import { reportApi } from '../api/reportApi'
import client from '../api/client'
import { GENERATED_ROUTES } from '../../generated/routes'
import { useTheme } from '../context/ThemeContext'

const routesByModule = GENERATED_ROUTES.reduce((acc, r) => {
  if (!acc[r.module_code]) acc[r.module_code] = []
  acc[r.module_code].push(r)
  return acc
}, {})

// ── Shared active / hover helpers (all use CSS vars) ──────────────────────────
const activeStyle = {
  background: 'var(--nav-active-bg)',
  boxShadow:  'inset 3px 0 0 var(--nav-active-border)',
  color:      'var(--nav-active-text)',
}
const inactiveStyle = { color: 'var(--nav-text)' }

function navEnter(e) {
  if (!e.currentTarget.style.boxShadow?.includes('inset')) {
    e.currentTarget.style.background = 'var(--nav-bg-hover)'
    e.currentTarget.style.color      = 'var(--nav-text-hover)'
  }
}
function navLeave(e) {
  if (!e.currentTarget.style.boxShadow?.includes('inset')) {
    e.currentTarget.style.background = ''
    e.currentTarget.style.color      = 'var(--nav-text)'
  }
}

// ── Top-level nav item ─────────────────────────────────────────────────────────
function NavItem({ to, icon: Icon, label, end = false, badge = null, badgeUrgent = false, collapsed = false }) {
  return (
    <NavLink to={to} end={end}
      title={collapsed ? label : undefined}
      className="flex items-center py-2 rounded-xl text-sm font-medium mx-2 transition-all duration-150"
      style={({ isActive }) => ({
        justifyContent: collapsed ? 'center' : 'space-between',
        paddingLeft:    collapsed ? 0 : 12,
        paddingRight:   collapsed ? 0 : 12,
        ...(isActive ? activeStyle : inactiveStyle),
      })}
      onMouseEnter={navEnter}
      onMouseLeave={navLeave}>
      {({ isActive }) => (
        <>
          <span className={collapsed ? '' : 'flex items-center gap-2.5'}>
            <span className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 transition-colors"
              style={{ background: isActive ? 'var(--nav-icon-bg-active)' : 'var(--nav-icon-bg)' }}>
              <Icon className="h-3.5 w-3.5"
                style={{ color: isActive ? 'var(--nav-icon-color-active)' : 'var(--nav-icon-color)' }} />
            </span>
            {!collapsed && <span className="truncate leading-tight">{label}</span>}
          </span>
          {!collapsed && badge != null && badge > 0 && (
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full flex-shrink-0 ml-1"
              style={badgeUrgent
                ? { background: '#ef4444', color: '#fff' }
                : { background: 'var(--badge-bg)', color: 'var(--badge-text)' }}>
              {badge}
            </span>
          )}
        </>
      )}
    </NavLink>
  )
}

// ── Shared child link (forms + custom pages inside a module) ──────────────────
function ModuleLink({ to, icon: Icon, label }) {
  return (
    <NavLink to={to}
      className="flex items-center gap-2 px-3 py-1.5 text-[13px] rounded-lg transition-all"
      style={({ isActive }) => isActive
        ? { color: 'var(--nav-active-text)', background: 'var(--nav-active-bg)', fontWeight: 600 }
        : { color: 'var(--nav-text)' }}
      onMouseEnter={e => {
        if (e.currentTarget.style.fontWeight !== '600') {
          e.currentTarget.style.background = 'var(--nav-bg-hover)'
          e.currentTarget.style.color      = 'var(--nav-text-hover)'
        }
      }}
      onMouseLeave={e => {
        if (e.currentTarget.style.fontWeight !== '600') {
          e.currentTarget.style.background = ''
          e.currentTarget.style.color      = 'var(--nav-text)'
        }
      }}>
      <Icon className="h-3.5 w-3.5 flex-shrink-0" style={{ color: 'var(--nav-icon-color)' }} />
      <span className="truncate">{label}</span>
    </NavLink>
  )
}

// ── Module accordion group ─────────────────────────────────────────────────────
function ModuleGroup({ module, forms, customPages = [], collapsed = false }: any) {
  const [open, setOpen] = useState(false)
  const items = [
    ...forms.map(f => ({ key: f.table_code, to: f.list_path, label: f.display_name, icon: FileText, order: f.order_index ?? 99 })),
    ...customPages.map(p => ({ key: `cp-${p.page_code}`, to: `/custom/${p.page_code}`, label: p.page_title, icon: FileCode2, order: p.order_index ?? 50 })),
  ].sort((a, b) => a.order - b.order)

  if (collapsed) {
    return (
      <div className="mx-2 flex justify-center py-1" title={module.name}>
        <span className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0"
          style={{ background: 'var(--nav-icon-bg)', fontSize: 14 }}>
          {module.icon}
        </span>
      </div>
    )
  }

  return (
    <div className="mx-2">
      <button type="button" onClick={() => setOpen(o => !o)}
        className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-sm font-medium transition-all"
        style={{ color: 'var(--nav-text)' }}
        onMouseEnter={e => { e.currentTarget.style.background = 'var(--nav-bg-hover)'; e.currentTarget.style.color = 'var(--nav-text-hover)' }}
        onMouseLeave={e => { e.currentTarget.style.background = ''; e.currentTarget.style.color = 'var(--nav-text)' }}>
        <span className="flex items-center gap-2.5">
          <span className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 text-base"
            style={{ background: 'var(--nav-icon-bg)' }}>
            <span style={{ fontSize: 14 }}>{module.icon}</span>
          </span>
          <span className="truncate">{module.name}</span>
        </span>
        {open
          ? <ChevronDown className="h-3.5 w-3.5 flex-shrink-0" style={{ color: 'var(--nav-icon-color)' }} />
          : <ChevronRight className="h-3.5 w-3.5 flex-shrink-0" style={{ color: 'var(--nav-icon-color)' }} />}
      </button>

      {open && (
        <div className="ml-3 mt-0.5 pl-6 space-y-0.5"
          style={{ borderLeft: '2px solid var(--section-line)' }}>
          {items.map(item => (
            <ModuleLink key={item.key} to={item.to} icon={item.icon} label={item.label} />
          ))}
        </div>
      )}
    </div>
  )
}

// ── Reports accordion ──────────────────────────────────────────────────────────
function ReportsGroup({ reports, collapsed = false }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  if (!reports.length) return null
  if (collapsed) {
    return (
      <div className="mx-2 flex justify-center py-1" title="Reports">
        <span className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0"
          style={{ background: 'var(--nav-icon-bg)' }}>
          <BarChart2 className="h-3.5 w-3.5" style={{ color: 'var(--nav-icon-color)' }} />
        </span>
      </div>
    )
  }
  return (
    <div className="mx-2">
      <button type="button" onClick={() => setOpen(o => !o)}
        className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-sm font-medium transition-all"
        style={{ color: 'var(--nav-text)' }}
        onMouseEnter={e => { e.currentTarget.style.background = 'var(--nav-bg-hover)'; e.currentTarget.style.color = 'var(--nav-text-hover)' }}
        onMouseLeave={e => { e.currentTarget.style.background = ''; e.currentTarget.style.color = 'var(--nav-text)' }}>
        <span className="flex items-center gap-2.5">
          <span className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0"
            style={{ background: 'var(--nav-icon-bg)' }}>
            <BarChart2 className="h-3.5 w-3.5" style={{ color: 'var(--nav-icon-color)' }} />
          </span>
          <span className="truncate">{t('sidebar_reports')}</span>
          <span className="text-[10px] font-semibold" style={{ color: 'var(--nav-icon-color)' }}>{reports.length}</span>
        </span>
        {open
          ? <ChevronDown className="h-3.5 w-3.5 flex-shrink-0" style={{ color: 'var(--nav-icon-color)' }} />
          : <ChevronRight className="h-3.5 w-3.5 flex-shrink-0" style={{ color: 'var(--nav-icon-color)' }} />}
      </button>
      {open && (
        <div className="ml-3 mt-0.5 pl-6 space-y-0.5"
          style={{ borderLeft: '2px solid var(--section-line)' }}>
          {reports.map(r => (
            <NavLink key={r.id} to={`/reports/${r.id}`}
              className="flex items-center gap-2 px-3 py-1.5 text-[13px] rounded-lg transition-all"
              style={({ isActive }) => isActive
                ? { color: 'var(--nav-active-text)', background: 'var(--nav-active-bg)', fontWeight: 600 }
                : { color: 'var(--nav-text)' }}>
              <BarChart2 className="h-3.5 w-3.5 flex-shrink-0" style={{ color: 'var(--nav-icon-color)' }} />
              <span className="truncate">{r.report_name}</span>
            </NavLink>
          ))}
        </div>
      )}
    </div>
  )
}

// ── Section label ──────────────────────────────────────────────────────────────
function SectionLabel({ children, collapsed }) {
  if (collapsed) return <div className="h-px mx-3 my-2" style={{ background: 'var(--section-line)' }} />
  return (
    <div className="flex items-center gap-2 px-4 pt-4 pb-1.5 select-none">
      <span className="text-[9px] font-bold uppercase tracking-[0.18em] whitespace-nowrap"
        style={{ color: 'var(--section-label)' }}>
        {children}
      </span>
      <div className="flex-1 h-px" style={{ background: 'var(--section-line)' }} />
    </div>
  )
}

// ── Theme switcher (3 dots) ────────────────────────────────────────────────────
const THEMES = [
  { key: 'default', label: 'Default', dot: 'linear-gradient(135deg,#6366f1,#8b5cf6)' },
  { key: 'dark',    label: 'Dark',    dot: 'linear-gradient(135deg,#0f172a,#1e293b)'  },
  { key: 'blue',    label: 'Ocean',   dot: 'linear-gradient(135deg,#2563eb,#06b6d4)'  },
]

function ThemeSwitcher() {
  const { theme, setTheme } = useTheme()
  return (
    <div className="flex items-center gap-1.5">
      {THEMES.map(t => (
        <button key={t.key} title={t.label} onClick={() => setTheme(t.key)}
          style={{
            width: 14, height: 14, borderRadius: '50%', background: t.dot,
            outline: theme === t.key ? '2px solid var(--nav-active-border)' : '2px solid transparent',
            outlineOffset: '1px', transition: 'outline 0.15s',
            flexShrink: 0,
          }} />
      ))}
    </div>
  )
}

// ── Main sidebar ───────────────────────────────────────────────────────────────
export default function Sidebar({ open = false }) {
  const { t } = useI18n()
  const { user, logout, isEntityAdmin, isPortalUser, userType } = useAuth()
  const navigate = useNavigate()

  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem('sidebar_collapsed') === 'true'
  )
  const toggleCollapse = () => setCollapsed(v => {
    const next = !v
    localStorage.setItem('sidebar_collapsed', String(next))
    return next
  })

  const initials = user?.full_name
    ?.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase() ?? '?'

  const { data: accessibleFormCodes, isSuccess: accessLoaded } = useQuery({
    queryKey: ['my-form-access', user?.id],
    queryFn:  () => client.get('/user/form-access').then(r => r.data),
    enabled:  !!user,
    staleTime: 120_000,
  })

  const { data: dbModules = [] } = useQuery({
    queryKey: ['modules-all'],
    queryFn:  adminApi.getAllModules,
    staleTime: 60_000,
  })

  const { data: dbForms = [], isSuccess: dbFormsLoaded } = useQuery({
    queryKey: ['form-workflow-forms'],
    queryFn:  formWorkflowApi.listForms,
    staleTime: 60_000,
  })

  const { data: allCustomPages = [] } = useQuery({
    queryKey: ['custom-pages'],
    queryFn:  () => client.get('/admin/custom-pages').then(r => r.data),
    enabled:  !!user,
    staleTime: 60_000,
  })
  const activeCustomPages = allCustomPages.filter(p => p.is_active)

  const moduleMetaMap = dbModules.reduce((acc, m) => {
    acc[m.module_code] = {
      name: m.module_name,
      icon: m.icon || '📁',
      order: m.order_index ?? 99,
      parent: m.parent_module_code || null,
    }
    return acc
  }, {})

  // Only show a form if it exists in BOTH routes.jsx and the database
  const dbFormCodes = new Set(dbForms.map(f => f.table_code))

  const formOrderMap = dbForms.reduce((acc, f) => {
    acc[f.table_code] = f.order_index ?? 99
    return acc
  }, {})

  // Live module_code from DB overrides the baked-in value in GENERATED_ROUTES
  // so re-assigning a form to a new module is reflected without re-generating code
  const formModuleMap = dbForms.reduce((acc, f) => {
    if (f.module_code) acc[f.table_code] = f.module_code
    return acc
  }, {})

  const { data: myReports = [] } = useQuery({
    queryKey: ['my-reports'],
    queryFn:  reportApi.myList,
    enabled:  !!user,
    staleTime: 0,
  })

  const { data: inboxItems = [] } = useQuery({
    queryKey: ['my-inbox'],
    queryFn:  () => client.get('/applications/inbox').then(r => r.data),
    enabled:  !!user,
    staleTime: 30_000,
    retry: false,
  })

  const { data: inboxFormCodes = [] } = useQuery({
    queryKey: ['inbox-form-codes'],
    queryFn:  () => client.get('/applications/inbox-form-codes').then(r => r.data),
    enabled:  !!user,
    staleTime: 120_000,
    retry: false,
  })

  const inboxCount   = inboxItems.length
  const inboxUrgent  = inboxItems.filter(a => ['BREACHED', 'AT_RISK'].includes(a.sla_status)).length
  const inboxFormSet = new Set(inboxFormCodes)

  const visibleRoutes = !user || !dbFormsLoaded
    ? []
    : user.is_superuser
      ? GENERATED_ROUTES.filter(r => dbFormCodes.has(r.table_code))
      : accessLoaded
        ? GENERATED_ROUTES.filter(r => dbFormCodes.has(r.table_code) && (accessibleFormCodes || []).includes(r.table_code))
        : []

  // Only forms on an INBOX-MODE workflow are accessed via Applications/My Inbox — hide those from
  // the module nav. Forms on a non-inbox workflow (or save-only forms) stay in the module sidebar.
  // `inboxFormSet` = forms whose workflow has inbox_mode=true (from /applications/inbox-form-codes).
  const nonInboxRoutes = visibleRoutes.filter(r => !inboxFormSet.has(r.table_code))

  const activeCodes = [...new Set(nonInboxRoutes.map(r => formModuleMap[r.table_code] || r.module_code))]
  // Module group only renders if a record exists in cfg_modules (no fallback to raw code)
  const flatActiveModules = activeCodes
    .filter(code => !!moduleMetaMap[code])
    .map(code => ({
      code,
      name:   moduleMetaMap[code].name,
      icon:   moduleMetaMap[code].icon || '📁',
      order:  moduleMetaMap[code].order ?? 99,
      parent: moduleMetaMap[code].parent,
    }))
    .sort((a, b) => a.order - b.order)

  // Roll sub-modules up under their parent so the sidebar renders as a 2-level tree.
  // - If a sub-module is active but its parent isn't (has no direct forms), we still
  //   render the parent as a header so users can find the sub-module beneath it.
  const activeModules = (() => {
    const byCode = new Map(flatActiveModules.map(m => [m.code, m]))
    // Ensure a parent placeholder exists for every active sub-module
    for (const m of flatActiveModules) {
      if (m.parent && !byCode.has(m.parent) && moduleMetaMap[m.parent]) {
        byCode.set(m.parent, {
          code: m.parent,
          name: moduleMetaMap[m.parent].name,
          icon: moduleMetaMap[m.parent].icon || '📁',
          order: moduleMetaMap[m.parent].order ?? 99,
          parent: null,
        })
      }
    }
    const tops = [...byCode.values()].filter(m => !m.parent).sort((a, b) => a.order - b.order)
    return tops.map(t => ({
      ...t,
      children: [...byCode.values()]
        .filter(m => m.parent === t.code)
        .sort((a, b) => a.order - b.order),
    }))
  })()

  const totalForms = nonInboxRoutes.length

  const handleLogout = () => {
    logout()
    navigate('/login')
  }

  return (
    <aside
      className={`flex flex-col flex-shrink-0 fixed inset-y-0 left-0 z-30 md:relative md:z-auto md:inset-auto transition-all duration-200 ease-in-out ${
        open ? 'translate-x-0' : '-translate-x-full'
      } md:translate-x-0`}
      style={{
        width:        collapsed ? 64 : 256,
        background:   'var(--sidebar-bg)',
        borderRight:  '1px solid var(--sidebar-border)',
        boxShadow:    '2px 0 20px var(--sidebar-shadow)',
      }}>

      {/* ── Brand area ── */}
      <div className="h-14 flex items-center px-3 gap-3 flex-shrink-0 relative overflow-hidden"
        style={{ background: 'var(--sidebar-brand)' }}>
        {/* Glow orb */}
        <div className="absolute pointer-events-none"
          style={{ top: -20, right: -20, width: 100, height: 100, borderRadius: '50%',
            background: `radial-gradient(circle, var(--sidebar-glow), transparent 70%)` }} />
        <div className="relative w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0"
          style={{ background: 'rgba(255,255,255,0.15)', border: '1px solid rgba(255,255,255,0.22)' }}>
          <Sparkles style={{ width: 15, height: 15, color: '#fff' }} />
        </div>
        {!collapsed && (
          <div className="relative min-w-0 flex-1">
            <img src={`${import.meta.env.BASE_URL}logo.png`} alt="GFP" className="h-5 w-auto object-contain"
              onError={e => { e.currentTarget.style.display = 'none' }} />
            <p className="text-white font-bold text-sm leading-none hidden" id="logo-fallback-s">GFP Platform</p>
            <p className="text-[11px] mt-0.5" style={{ color: 'rgba(196,181,253,0.75)' }}>
              {totalForms} form{totalForms !== 1 ? 's' : ''} active
            </p>
          </div>
        )}
      </div>

      {/* ── Navigation ── */}
      <nav className="flex-1 py-2 overflow-y-auto" style={{ scrollbarWidth: 'thin', scrollbarColor: 'var(--nav-icon-color) transparent' }}>

        {/* Dashboard */}
        <div className="px-2 mb-1">
          <NavItem to="/" end icon={LayoutDashboard} label="Dashboard" collapsed={collapsed} />
        </div>

        {/* Applications */}
        <SectionLabel collapsed={collapsed}>{t('sidebar_applications')}</SectionLabel>
        <div className="space-y-0.5">
          <NavItem to="/inbox" icon={Inbox} label="My Inbox"
            badge={inboxCount} badgeUrgent={inboxUrgent > 0} collapsed={collapsed} />
          <NavItem to="/applications"     icon={FolderOpen}  label="My Applications" collapsed={collapsed} />
          <NavItem to="/applications/new" icon={FolderPlus}  label="New Application" collapsed={collapsed} />
        </div>

        {/* Generated modules */}
        {activeModules.length > 0 && (
          <>
            <SectionLabel collapsed={collapsed}>{t('sidebar_modules')}</SectionLabel>
            <div className="space-y-0.5">
              {activeModules.flatMap(m => {
                const parentForms = nonInboxRoutes
                  .filter(r => (formModuleMap[r.table_code] || r.module_code) === m.code)
                  .sort((a, b) => (formOrderMap[a.table_code] ?? 99) - (formOrderMap[b.table_code] ?? 99))
                const rows: any[] = [
                  <ModuleGroup
                    key={m.code}
                    module={m}
                    forms={parentForms}
                    customPages={activeCustomPages.filter(p => p.module_code === m.code)}
                    collapsed={collapsed}
                  />
                ]
                // Sub-modules — same component, indented by wrapping div
                for (const child of (m.children || [])) {
                  const childForms = nonInboxRoutes
                    .filter(r => (formModuleMap[r.table_code] || r.module_code) === child.code)
                    .sort((a, b) => (formOrderMap[a.table_code] ?? 99) - (formOrderMap[b.table_code] ?? 99))
                  rows.push(
                    <div key={child.code} style={{ paddingLeft: collapsed ? 0 : 12 }}>
                      <ModuleGroup
                        module={child}
                        forms={childForms}
                        customPages={activeCustomPages.filter(p => p.module_code === child.code)}
                        collapsed={collapsed}
                      />
                    </div>
                  )
                }
                return rows
              })}
            </div>
          </>
        )}

        {/* Custom pages not attached to any module */}
        {(() => {
          const unattached = activeCustomPages.filter(p => !p.module_code)
          if (!unattached.length) return null
          return (
            <>
              <SectionLabel collapsed={collapsed}>{t('sidebar_pages')}</SectionLabel>
              <div className="space-y-0.5 px-2">
                {unattached
                  .sort((a, b) => (a.order_index ?? 50) - (b.order_index ?? 50))
                  .map(p => (
                    <NavLink key={p.page_code} to={`/custom/${p.page_code}`}
                      title={collapsed ? p.page_title : undefined}
                      className="flex items-center py-2 rounded-xl text-sm font-medium transition-all"
                      style={({ isActive }) => ({
                        justifyContent: collapsed ? 'center' : 'flex-start',
                        paddingLeft: collapsed ? 0 : 12,
                        paddingRight: collapsed ? 0 : 12,
                        ...(isActive ? activeStyle : inactiveStyle),
                      })}
                      onMouseEnter={navEnter}
                      onMouseLeave={navLeave}>
                      <span className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0"
                        style={{ background: 'var(--nav-icon-bg)' }}>
                        <FileCode2 className="h-3.5 w-3.5" style={{ color: 'var(--nav-icon-color)' }} />
                      </span>
                      {!collapsed && <span className="truncate ml-2.5">{p.page_title}</span>}
                    </NavLink>
                  ))}
              </div>
            </>
          )
        })()}

        {/* Empty state */}
        {totalForms === 0 && user?.is_superuser && (
          <div className="mt-4 mx-4 p-3 rounded-xl"
            style={{ border: '1px solid var(--section-line)', background: 'var(--footer-bg)' }}>
            <p className="text-xs" style={{ color: 'var(--nav-text)' }}>No forms yet.</p>
            <p className="text-xs mt-0.5" style={{ color: 'var(--nav-icon-color)' }}>
              Use Admin → Form Designer to generate forms.
            </p>
          </div>
        )}

        {/* Reports */}
        {myReports.length > 0 && (
          <>
            <SectionLabel collapsed={collapsed}>{t('sidebar_reports')}</SectionLabel>
            <div className="space-y-0.5">
              <ReportsGroup reports={myReports} collapsed={collapsed} />
            </div>
          </>
        )}

        {/* Entity admin: Access Control link */}
        {isEntityAdmin && (
          <>
            <SectionLabel collapsed={collapsed}>{t('sidebar_management')}</SectionLabel>
            <div className="space-y-0.5">
              <NavItem to="/portal-access" icon={Shield} label="Access Control" collapsed={collapsed} />
            </div>
          </>
        )}

        {/* Admin panel — superusers and developers */}
        {(user?.is_superuser || userType === 'DEVELOPER') && (
          <>
            <SectionLabel collapsed={collapsed}>{t('sidebar_admin')}</SectionLabel>
            <div className="space-y-0.5">
              <NavItem to="/admin" icon={Settings} label="Admin Panel" collapsed={collapsed} />
            </div>
          </>
        )}

        <div className="h-4" />
      </nav>

      {/* ── User footer ── */}
      {collapsed ? (
        <div className="p-3 flex-shrink-0 flex flex-col items-center gap-2"
          style={{ borderTop: '1px solid var(--sidebar-border)' }}>
          <div className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 text-white text-xs font-bold"
            title={user?.full_name ?? 'User'}
            style={{ background: 'linear-gradient(135deg,#6366f1,#8b5cf6)', boxShadow: '0 2px 8px rgba(99,102,241,0.4)', letterSpacing: '0.05em' }}>
            {initials}
          </div>
          <button onClick={handleLogout} title={t('header_logout')}
            className="p-1.5 rounded-lg transition-all flex-shrink-0"
            style={{ color: 'var(--nav-icon-color)' }}
            onMouseEnter={e => { e.currentTarget.style.color = '#ef4444'; e.currentTarget.style.background = 'rgba(239,68,68,0.08)' }}
            onMouseLeave={e => { e.currentTarget.style.color = 'var(--nav-icon-color)'; e.currentTarget.style.background = '' }}>
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <div className="p-3 flex-shrink-0"
          style={{ borderTop: '1px solid var(--sidebar-border)' }}>
          <div className="flex items-center gap-2.5 px-2.5 py-2.5 rounded-xl"
            style={{ background: 'var(--footer-bg)', border: '1px solid var(--footer-border)' }}>
            <div className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 text-white text-xs font-bold"
              style={{ background: 'linear-gradient(135deg,#6366f1,#8b5cf6)', boxShadow: '0 2px 8px rgba(99,102,241,0.4)', letterSpacing: '0.05em' }}>
              {initials}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[12px] font-semibold truncate leading-tight"
                style={{ color: 'var(--footer-name)' }}>
                {user?.full_name ?? 'User'}
              </p>
              <div className="flex items-center gap-2 mt-0.5">
                <p className="text-[10px] font-medium leading-tight"
                  style={{ color: 'var(--footer-role)' }}>
                  {user?.is_superuser ? 'Superuser' : isPortalUser ? 'Portal User' : isEntityAdmin ? 'Entity Admin' : userType === 'DEVELOPER' ? 'Developer' : (user?.role ?? 'User')}
                </p>
                <ThemeSwitcher />
              </div>
            </div>
            <button onClick={handleLogout} title={t('header_logout')}
              className="p-1.5 rounded-lg transition-all flex-shrink-0"
              style={{ color: 'var(--nav-icon-color)' }}
              onMouseEnter={e => { e.currentTarget.style.color = '#ef4444'; e.currentTarget.style.background = 'rgba(239,68,68,0.08)' }}
              onMouseLeave={e => { e.currentTarget.style.color = 'var(--nav-icon-color)'; e.currentTarget.style.background = '' }}>
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* ── Floating collapse toggle ── */}
      <button
        onClick={toggleCollapse}
        title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        style={{
          position: 'absolute', right: -13, top: 72,
          width: 26, height: 26, borderRadius: '50%',
          background: 'var(--sidebar-bg)',
          border: '1.5px solid var(--sidebar-border)',
          boxShadow: '0 2px 8px rgba(15,23,42,0.15)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          cursor: 'pointer', zIndex: 20,
          transition: 'box-shadow 0.15s, background 0.15s',
        }}
        onMouseEnter={e => { e.currentTarget.style.background = '#eef2ff'; e.currentTarget.style.boxShadow = '0 4px 12px rgba(99,102,241,0.25)' }}
        onMouseLeave={e => { e.currentTarget.style.background = 'var(--sidebar-bg)'; e.currentTarget.style.boxShadow = '0 2px 8px rgba(15,23,42,0.15)' }}
      >
        <ChevronLeft
          className="h-3.5 w-3.5 transition-transform duration-200"
          style={{ color: '#6366f1', transform: collapsed ? 'rotate(180deg)' : 'rotate(0deg)' }}
        />
      </button>

    </aside>
  )
}
