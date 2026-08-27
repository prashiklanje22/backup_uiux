import React, { useState, useRef, useLayoutEffect, useEffect } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  LayoutDashboard, Settings, ChevronDown, ChevronRight, Menu, FileText,
  BarChart2, Inbox, FolderPlus, FolderOpen,
  Sparkles, LogOut, FileCode2, Shield,
  Wallet, ScrollText, Receipt,
} from 'lucide-react'
import { useAuth } from '../auth/AuthContext'
import { useI18n } from '../i18n'
import { adminApi } from '../api/adminApi'
import { formWorkflowApi } from '../api/moduleApi'
import { reportApi } from '../api/reportApi'
import client from '../api/client'
import { GENERATED_ROUTES } from '../../generated/routes'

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
      className="flex items-center py-2 rounded-xl text-sm font-medium mx-2 transition-all duration-150 sidebar-hover-grow"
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
      className="flex items-center gap-2 px-3 py-1.5 text-[13px] rounded-lg transition-all sidebar-hover-grow"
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

// Module icons are meant to be a single emoji (the admin form enforces
// maxLength=4). Guard against stray text data (e.g. an icon *name* saved by
// mistake) so a bad value can't stretch the row out of alignment — fall back
// to the default folder icon instead.
function safeModuleIcon(icon) {
  return icon && icon.length <= 4 ? icon : '📁'
}

// Known modules get a line icon matching the rest of the nav (Dashboard,
// My Inbox, etc. are all Lucide icons) instead of an admin-entered emoji, so
// the module list doesn't read as a visually separate, later-added section.
// Anything without a mapping — including modules an admin adds later —
// still falls back to its own emoji via safeModuleIcon above.
const MODULE_ICON_MAP = {
  BUDGET: Wallet,
  SANCTION: ScrollText,
  BILL: Receipt,
}

function ModuleIcon({ module, size = 14 }: any) {
  const Icon = MODULE_ICON_MAP[module.code]
  if (Icon) return <Icon style={{ width: size, height: size, color: 'var(--nav-icon-color)' }} />
  return <span style={{ fontSize: size }}>{safeModuleIcon(module.icon)}</span>
}

// ── Shared: scroll an expanding accordion group to the top of the sidebar,
// in step with its own max-height expand animation rather than after it.
// Re-reads scrollHeight every frame — as the accordion's real height grows,
// the scroll's own ceiling grows with it, so the two motions land together
// instead of "expand, then jump". Returns a cleanup fn for the calling effect.
function animateGroupToTop(open: boolean, groupRef: any) {
  if (!open) return undefined
  const groupEl = groupRef.current
  const navEl = groupEl?.closest('nav')
  if (!groupEl || !navEl) return undefined

  const groupTop = groupEl.getBoundingClientRect().top
  const navTop = navEl.getBoundingClientRect().top
  const delta = groupTop - navTop
  if (delta <= 0) return undefined

  const startScroll = navEl.scrollTop
  const targetScroll = startScroll + delta
  const duration = 300 // matches --dur-panel, so the scroll lands with the expand
  const startTime = performance.now()
  let raf = 0

  const step = (now: number) => {
    const t = Math.min(1, (now - startTime) / duration)
    const eased = 1 - Math.pow(1 - t, 3)
    const desired = startScroll + (targetScroll - startScroll) * eased
    const maxScroll = navEl.scrollHeight - navEl.clientHeight
    navEl.scrollTop = Math.min(desired, maxScroll)
    if (t < 1) raf = requestAnimationFrame(step)
  }
  raf = requestAnimationFrame(step)
  return () => cancelAnimationFrame(raf)
}

// ── Module accordion group ─────────────────────────────────────────────────────
function ModuleGroup({ module, forms, customPages = [], collapsed = false }: any) {
  const [open, setOpen] = useState(false)
  const accordionContentRef = useRef<any>(null)
  const groupRef = useRef<any>(null)
  const [accordionMaxH, setAccordionMaxH] = useState(0)

  // Expanding a module scrolls it to the top of the sidebar in step with
  // the accordion's own expand animation — not after it finishes. Each
  // frame re-reads the live scrollHeight (which is growing as the
  // max-height transition plays) so the scroll never outruns content
  // that hasn't rendered yet, and both motions land together.
  useEffect(() => { return animateGroupToTop(open, groupRef) }, [open])
  const items = [
    ...forms.map(f => ({ key: f.table_code, to: f.list_path, label: f.display_name, icon: FileText, order: f.order_index ?? 99 })),
    ...customPages.map(p => ({ key: `cp-${p.page_code}`, to: `/custom/${p.page_code}`, label: p.page_title, icon: FileCode2, order: p.order_index ?? 50 })),
  ].sort((a, b) => a.order - b.order)

  // Measure the real content height (rather than relying on CSS auto/fr
  // sizing, which collapsed unreliably this deep inside the sidebar's own
  // flex/scroll context) so the accordion transitions to its exact height.
  useLayoutEffect(() => {
    if (accordionContentRef.current) setAccordionMaxH(accordionContentRef.current.scrollHeight)
  }, [open, items.length])

  if (collapsed) {
    return (
      <div className="mx-2 flex justify-center py-1" title={module.name}>
        <span className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 overflow-hidden"
          style={{ background: 'var(--nav-icon-bg)', fontSize: 14 }}>
          <ModuleIcon module={module} />
        </span>
      </div>
    )
  }

  return (
    <div className="mx-2" ref={groupRef}>
      <button type="button" onClick={() => setOpen(o => !o)}
        className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-sm font-medium transition-all sidebar-hover-grow"
        style={{ color: 'var(--nav-text)' }}
        onMouseEnter={e => { e.currentTarget.style.background = 'var(--nav-bg-hover)'; e.currentTarget.style.color = 'var(--nav-text-hover)' }}
        onMouseLeave={e => { e.currentTarget.style.background = ''; e.currentTarget.style.color = 'var(--nav-text)' }}>
        <span className="flex items-center gap-2.5">
          <span className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 text-base overflow-hidden"
            style={{ background: 'var(--nav-icon-bg)' }}>
            <ModuleIcon module={module} />
          </span>
          <span className="truncate">{module.name}</span>
        </span>
        {open
          ? <ChevronDown className="h-3.5 w-3.5 flex-shrink-0" style={{ color: 'var(--nav-icon-color)' }} />
          : <ChevronRight className="h-3.5 w-3.5 flex-shrink-0" style={{ color: 'var(--nav-icon-color)' }} />}
      </button>

      <div className="sidebar-accordion" style={{ maxHeight: open ? accordionMaxH : 0 }}>
        <div ref={accordionContentRef} className="ml-3 mt-0.5 pl-6 space-y-0.5"
          style={{ borderLeft: '2px solid var(--section-line)' }}>
          {items.map(item => (
            <ModuleLink key={item.key} to={item.to} icon={item.icon} label={item.label} />
          ))}
        </div>
      </div>
    </div>
  )
}

// ── Reports accordion ──────────────────────────────────────────────────────────
function ReportsGroup({ reports, collapsed = false }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const accordionContentRef = useRef<any>(null)
  const groupRef = useRef<any>(null)
  const [accordionMaxH, setAccordionMaxH] = useState(0)

  // Expanding Reports scrolls it to the top of the sidebar in step with
  // the accordion's own expand animation — not after it finishes. Each
  // frame re-reads the live scrollHeight (which is growing as the
  // max-height transition plays) so the scroll never outruns content
  // that hasn't rendered yet, and both motions land together.
  useEffect(() => { return animateGroupToTop(open, groupRef) }, [open])

  useLayoutEffect(() => {
    if (accordionContentRef.current) setAccordionMaxH(accordionContentRef.current.scrollHeight)
  }, [open, reports.length])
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
    <div className="mx-2" ref={groupRef}>
      <button type="button" onClick={() => setOpen(o => !o)}
        className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-sm font-medium transition-all sidebar-hover-grow"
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
      <div className="sidebar-accordion" style={{ maxHeight: open ? accordionMaxH : 0 }}>
        <div ref={accordionContentRef} className="ml-3 mt-0.5 pl-6 space-y-0.5"
          style={{ borderLeft: '2px solid var(--section-line)' }}>
          {reports.map(r => (
            <NavLink key={r.id} to={`/reports/${r.id}`}
              className="flex items-center gap-2 px-3 py-1.5 text-[13px] rounded-lg transition-all sidebar-hover-grow"
              style={({ isActive }) => isActive
                ? { color: 'var(--nav-active-text)', background: 'var(--nav-active-bg)', fontWeight: 600 }
                : { color: 'var(--nav-text)' }}>
              <BarChart2 className="h-3.5 w-3.5 flex-shrink-0" style={{ color: 'var(--nav-icon-color)' }} />
              <span className="truncate">{r.report_name}</span>
            </NavLink>
          ))}
        </div>
      </div>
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
      } md:transform-none`}
      style={{
        width:        collapsed ? 64 : 256,
        background:   'var(--sidebar-bg)',
      }}>

      {/* ── Brand area. Expanded: full width, logo + name + a corner toggle.
           Collapsed: shrinks to the same width as the icon rail below it and
           drops the logo/name entirely — the toggle button takes over that
           spot instead of floating a full-width bar over the page. ── */}
      <div className="h-14 flex items-center px-3 gap-3 flex-shrink-0 relative overflow-hidden"
        style={{
          width: collapsed ? 64 : 256,
          transition: 'width 0.2s ease-in-out',
          // Above the header's z-10 so this overlaps ON TOP of it when
          // collapsed (aside itself drops to z-auto at the md: breakpoint,
          // so the header would otherwise paint over this on desktop).
          // Paints the same gradient the same viewport-pinned way as the
          // header (see Header.tsx) — same image, same size, same origin —
          // so the two bars resolve to one continuous gradient.
          zIndex: 20,
          backgroundImage: 'var(--sidebar-brand)',
          backgroundAttachment: 'fixed',
          backgroundSize: '100vw 3.5rem',
          backgroundPosition: '0 0',
        }}>
        {/* Glow orb */}
        <div className="absolute pointer-events-none"
          style={{ top: -20, right: -20, width: 100, height: 100, borderRadius: '50%',
            background: `radial-gradient(circle, var(--sidebar-glow), transparent 70%)` }} />
        {/* Logo + name stay mounted through the collapse/expand transition
            (rather than popping in/out) and only fade — that's what turns
            the previous hard "jump" into a smooth appearance. Expanding
            delays the fade slightly so the strip has room to widen first;
            collapsing fades immediately, right as it starts narrowing. */}
        <div className="relative w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0"
          style={{
            background: 'var(--strip-badge-bg)', border: '1px solid var(--strip-badge-border)',
            opacity: collapsed ? 0 : 1, pointerEvents: collapsed ? 'none' : 'auto',
            transition: collapsed ? 'opacity 0.12s ease' : 'opacity 0.15s ease 0.08s',
          }}>
          <Sparkles style={{ width: 15, height: 15, color: 'var(--strip-ink)' }} />
        </div>
        <div className="relative min-w-0 flex-1"
          style={{
            paddingRight: 34,
            opacity: collapsed ? 0 : 1, pointerEvents: collapsed ? 'none' : 'auto',
            transition: collapsed ? 'opacity 0.12s ease' : 'opacity 0.15s ease 0.08s',
          }}>
          {/* Light's brand strip is now a saturated color bar too (same as
              Dark/Colorful), so all three themes use the same white-text
              logo.png — no per-theme recolored variant needed any more. */}
          <img
            src={`${import.meta.env.BASE_URL}logo.png`}
            alt="GFP" className="h-5 w-auto object-contain"
            onError={e => { e.currentTarget.style.display = 'none' }} />
          <p className="font-bold text-sm leading-none hidden" id="logo-fallback-s" style={{ color: 'var(--strip-ink)' }}>GFP Platform</p>
          <p className="text-[11px] mt-0.5" style={{ color: 'var(--sidebar-brand-subtext)' }}>
            {totalForms} form{totalForms !== 1 ? 's' : ''} active
          </p>
        </div>
        {/* Toggle sits absolutely positioned — kept out of the flex flow so
            it can never compete with (and overlap) the wordmark/text for row
            width when expanded. Collapsed, it re-centers and takes over the
            whole strip in place of the hidden logo/name. */}
        <button
          onClick={toggleCollapse}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="absolute rounded-lg flex items-center justify-center sidebar-hover-grow"
          style={{
            top: 14, width: 28, height: 28, zIndex: 1,
            ...(collapsed ? { left: '50%', transform: 'translateX(-50%)' } : { right: 10 }),
            background: 'var(--strip-badge-bg)', border: '1px solid var(--strip-badge-border)', color: 'var(--strip-ink)',
          }}>
          <Menu style={{ width: 15, height: 15, transition: 'transform 0.2s ease', transform: collapsed ? 'rotate(90deg)' : 'rotate(0deg)' }} />
        </button>
      </div>

      {/* ── Nav + footer, bordered — kept separate from the brand strip above so
           that strip can merge visually into the header bar without a seam ── */}
      <div className="flex-1 flex flex-col min-h-0" style={{ borderRight: '1px solid var(--sidebar-border)', boxShadow: '2px 0 20px var(--sidebar-shadow)' }}>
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
                      className="flex items-center py-2 rounded-xl text-sm font-medium transition-all sidebar-hover-grow"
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
            style={{ background: 'var(--btn-primary-bg)', boxShadow: 'var(--btn-primary-shadow)', letterSpacing: '0.05em' }}>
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
              style={{ background: 'var(--btn-primary-bg)', boxShadow: 'var(--btn-primary-shadow)', letterSpacing: '0.05em' }}>
              {initials}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[12px] font-semibold truncate leading-tight"
                style={{ color: 'var(--footer-name)' }}>
                {user?.full_name ?? 'User'}
              </p>
              <p className="text-[10px] font-medium leading-tight mt-0.5"
                style={{ color: 'var(--footer-role)' }}>
                {user?.is_superuser ? 'Superuser' : isPortalUser ? 'Portal User' : isEntityAdmin ? 'Entity Admin' : userType === 'DEVELOPER' ? 'Developer' : (user?.role ?? 'User')}
              </p>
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
      </div>

    </aside>
  )
}
