import React, { useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useAuth } from '../core/auth/AuthContext'
import {
  Table2, LayoutDashboard,
  GitBranch, BarChart2, Plug, Database, Box,
  BookOpen, Layers, KeyRound, ShieldCheck, Wrench,
  PanelTop, FileText, List, Code2, Zap, Sparkles, ArrowLeft, FileCode2, ChevronLeft,
  Building2, Hash, Rocket, Activity, HardDrive, Bell, Lock, ScrollText,
} from 'lucide-react'

const NAV_SECTIONS = [
  {
    label: null,
    items: [
      { to: '/admin', end: true, icon: LayoutDashboard, label: 'Overview', color: '#6366f1' },
    ],
  },
  {
    label: 'Organisation',
    items: [
      { to: '/admin/entities', end: false, icon: Building2, label: 'Entity Manager',  color: '#0ea5e9' },
      { to: '/admin/branches', end: false, icon: GitBranch, label: 'Branch Manager',  color: '#8b5cf6' },
    ],
  },
  {
    label: 'Access',
    items: [
      { to: '/admin/access', end: false, icon: KeyRound, label: 'Access Control', color: '#ef4444', toolCode: 'ACCESS_CONTROL' },
      { to: '/admin/security', end: false, icon: Lock, label: 'Security', color: '#0ea5e9' },
    ],
  },
  {
    label: 'Design',
    items: [
      { to: '/admin/masters',        end: false, icon: Database,    label: 'Master Data',      color: '#10b981', toolCode: 'MASTER_DATA'      },
      { to: '/admin/field-library',  end: false, icon: BookOpen,    label: 'Field Library',    color: '#f59e0b', toolCode: 'FIELD_LIBRARY'    },
      { to: '/admin/db-designer',    end: false, icon: HardDrive,   label: 'DB Designer',      color: '#10b981', toolCode: 'DB_DESIGNER'      },
      { to: '/admin/table-designer', end: false, icon: Table2,      label: 'Form Designer',    color: '#3b82f6', toolCode: 'TABLE_DESIGNER'   },
      { to: '/admin/lookups',        end: false, icon: List,        label: 'Lookup Designer',  color: '#8b5cf6', toolCode: 'LOOKUPS'          },
      { to: '/admin/procedures',     end: false, icon: Code2,       label: 'Procedures',       color: '#06b6d4', toolCode: 'PROCEDURES'       },
      { to: '/admin/form-rules',     end: false, icon: Zap,         label: 'Form Rules',       color: '#f97316', toolCode: 'FORM_RULES'       },
    ],
  },
  {
    label: 'Workflow',
    items: [
      { to: '/admin/modules',     end: false, icon: Box,         label: 'Module Manager',    color: '#6366f1', toolCode: 'MODULE_MANAGER'    },
      { to: '/admin/stages',      end: false, icon: Layers,      label: 'Stage Catalog',     color: '#8b5cf6', toolCode: 'WORKFLOW_DESIGNER' },
      { to: '/admin/workflows',   end: false, icon: GitBranch,   label: 'Workflow Designer', color: '#10b981', toolCode: 'WORKFLOW_DESIGNER' },
      { to: '/admin/stage-roles', end: false, icon: ShieldCheck, label: 'Stage Roles',       color: '#3b82f6', toolCode: 'WORKFLOW_DESIGNER' },
      { to: '/admin/doc-types',   end: false, icon: FileText,    label: 'Document Types',    color: '#f59e0b', toolCode: 'WORKFLOW_DESIGNER' },
    ],
  },
  {
    label: 'Tools',
    items: [
      { to: '/admin/dashboards',   end: false, icon: PanelTop,  label: 'Dashboard Engine', color: '#ec4899', toolCode: 'DASHBOARD_ENGINE' },
      { to: '/admin/reports',      end: false, icon: BarChart2, label: 'Report Builder',   color: '#f97316', toolCode: 'REPORT_BUILDER'   },
      { to: '/admin/integrations', end: false, icon: Plug,      label: 'Integrations',     color: '#06b6d4', toolCode: 'INTEGRATIONS'     },
      { to: '/admin/dev-tools',    end: false, icon: Wrench,    label: 'Dev Tools',        color: '#64748b', toolCode: 'DEV_TOOLS'        },
      { to: '/admin/deploy',       end: false, icon: Rocket,    label: 'Deploy',           color: '#6366f1', toolCode: 'DEPLOY'           },
      { to: '/admin/audit-trail',    end: false, icon: Activity,  label: 'Audit Trail',    color: '#8b5cf6', toolCode: 'AUDIT_TRAIL'    },
      { to: '/admin/audit-activity', end: false, icon: ScrollText, label: 'Audit Activity', color: '#14b8a6', toolCode: 'AUDIT_TRAIL'   },
      { to: '/admin/notifications',  end: false, icon: Bell,      label: 'Notifications',  color: '#6366f1'                                  },
      { to: '/admin/esign',          end: false, icon: ShieldCheck, label: 'E-Signing',    color: '#e11d48'                                  },
    ],
  },
  {
    label: 'Numbering',
    items: [
      { to: '/admin/doc-series', end: false, icon: Hash, label: 'Document Series', color: '#0891b2', toolCode: 'DOC_SERIES' },
    ],
  },
  {
    label: 'Custom',
    items: [
      { to: '/admin/custom-pages', end: false, icon: FileCode2, label: 'Custom Pages', color: '#7c3aed', toolCode: 'CUSTOM_PAGES' },
    ],
  },
  {
    label: 'Reference Data',
    items: [
      { to: '/admin/code-master', end: false, icon: BookOpen, label: 'Code Master', color: '#6366f1', toolCode: 'CODE_MASTER' },
    ],
  },
]

export default function AdminShell() {
  const navigate = useNavigate()
  const { user, toolCodes } = useAuth()
  const initials = user?.full_name
    ?.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase() ?? 'A'

  const isDeveloper = !user?.is_superuser && user?.user_type === 'DEVELOPER'
  const allowedTools = new Set(toolCodes)

  const visibleSections = NAV_SECTIONS.map(section => ({
    ...section,
    items: section.items.filter((item: any) =>
      !isDeveloper || !item.toolCode || allowedTools.has(item.toolCode)
    ),
  })).filter(section => section.items.length > 0)

  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem('admin_sidebar_collapsed') === 'true'
  )

  const toggle = () => setCollapsed(v => {
    const next = !v
    localStorage.setItem('admin_sidebar_collapsed', String(next))
    return next
  })

  return (
    <div className="flex h-screen overflow-hidden" style={{ background: '#f1f5f9' }}>

      {/* ── Sidebar ── */}
      <aside
        className="flex-shrink-0 flex flex-col bg-white transition-all duration-200"
        style={{
          width: collapsed ? 64 : 240,
          boxShadow: '2px 0 24px rgba(15,23,42,0.07)',
          borderRight: '1px solid #e2e8f0',
          position: 'relative',
        }}
      >

        {/* ── Brand area ── */}
        <div
          className="px-3 pt-4 pb-4 flex-shrink-0 relative overflow-hidden"
          style={{ background: 'var(--sidebar-brand)' }}
        >
          {/* Glow orb */}
          <div className="absolute pointer-events-none"
            style={{ top: -30, right: -30, width: 140, height: 140, borderRadius: '50%',
              background: 'radial-gradient(circle, rgba(167,139,250,0.28), transparent 70%)' }} />

          {collapsed ? (
            <div className="relative flex justify-center">
              <div className="w-9 h-9 rounded-xl flex items-center justify-center"
                style={{ background: 'rgba(255,255,255,0.15)', border: '1px solid rgba(255,255,255,0.22)' }}>
                <Sparkles style={{ width: 17, height: 17, color: '#fff' }} />
              </div>
            </div>
          ) : (
            <div className="relative">
              <div className="flex items-center gap-3 mb-3">
                <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0"
                  style={{ background: 'rgba(255,255,255,0.15)', border: '1px solid rgba(255,255,255,0.22)' }}>
                  <Sparkles style={{ width: 17, height: 17, color: '#fff' }} />
                </div>
                <div className="min-w-0 flex-1">
                  <img src={`${import.meta.env.BASE_URL}logo.png`} alt="VG" className="h-5 w-auto object-contain"
                    onError={e => { e.currentTarget.style.display = 'none' }} />
                  <p className="text-white font-extrabold text-sm leading-none hidden" id="logo-fallback">VG Infotech</p>
                </div>
              </div>

              {/* Status row */}
              <div className="flex items-center gap-2">
                <span className="text-[9px] font-bold uppercase tracking-[0.2em]"
                  style={{ color: 'rgba(196,181,253,0.65)' }}>
                  Admin Console
                </span>
                <div className="flex-1 h-px" style={{ background: 'rgba(255,255,255,0.1)' }} />
                <div className="flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full"
                    style={{ background: '#10b981', boxShadow: '0 0 5px rgba(16,185,129,0.8)' }} />
                  <span className="text-[9px] font-medium" style={{ color: 'rgba(196,181,253,0.6)' }}>Live</span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ── Navigation ── */}
        <nav
          className="flex-1 overflow-y-auto py-2 px-2"
          style={{ scrollbarWidth: 'thin' }}
        >
          {/* Back to User Panel */}
          <button
            onClick={() => navigate('/')}
            title={collapsed ? 'User Panel' : undefined}
            className="w-full flex items-center py-2 mb-1 rounded-xl text-[13px] font-medium transition-all duration-150"
            style={{
              color: '#64748b',
              justifyContent: collapsed ? 'center' : 'flex-start',
              paddingLeft: collapsed ? 0 : 10,
              gap: collapsed ? 0 : 10,
            }}
            onMouseEnter={e => { e.currentTarget.style.background = '#eef2ff'; e.currentTarget.style.color = '#4f46e5' }}
            onMouseLeave={e => { e.currentTarget.style.background = ''; e.currentTarget.style.color = '#64748b' }}
          >
            <div className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0"
              style={{ background: '#f1f5f9' }}>
              <ChevronLeft className="h-4 w-4" style={{ color: '#94a3b8' }} />
            </div>
            {!collapsed && 'User Panel'}
          </button>

          <div className="h-px bg-slate-100 mb-2 mx-1" />

          {visibleSections.map((section, si) => (
            <div key={si} className={si > 0 ? 'mt-1' : ''}>

              {/* Section label — hidden when collapsed */}
              {section.label && !collapsed && (
                <div className="flex items-center gap-2 px-1.5 pt-4 pb-1.5 select-none">
                  <span className="text-[9px] font-bold uppercase tracking-[0.18em] text-slate-400/80 whitespace-nowrap">
                    {section.label}
                  </span>
                  <div className="flex-1 h-px bg-slate-100" />
                </div>
              )}
              {/* Collapsed: thin divider between groups */}
              {section.label && collapsed && si > 0 && (
                <div className="h-px bg-slate-100 my-2 mx-1" />
              )}

              {/* Nav links */}
              <div className="space-y-0.5">
                {section.items.map(({ to, end, icon: Icon, label, color }) => (
                  <NavLink
                    key={to}
                    to={to}
                    end={end}
                    title={collapsed ? label : undefined}
                    className="flex items-center py-2 rounded-xl text-sm font-medium transition-all duration-150"
                    style={({ isActive }) => ({
                      justifyContent: collapsed ? 'center' : 'flex-start',
                      paddingLeft: collapsed ? 0 : 10,
                      gap: collapsed ? 0 : 10,
                      ...(isActive
                        ? { background: `${color}12`, boxShadow: `inset 3px 0 0 ${color}`, color }
                        : { color: '#64748b' }),
                    })}
                    onMouseEnter={e => {
                      if (!e.currentTarget.style.boxShadow?.includes('inset')) {
                        e.currentTarget.style.background = '#f8fafc'
                        e.currentTarget.style.color = '#334155'
                      }
                    }}
                    onMouseLeave={e => {
                      if (!e.currentTarget.style.boxShadow?.includes('inset')) {
                        e.currentTarget.style.background = ''
                        e.currentTarget.style.color = '#64748b'
                      }
                    }}
                  >
                    {({ isActive }) => (
                      <>
                        <div
                          className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 transition-all duration-150"
                          style={{ background: isActive ? `${color}18` : '#f1f5f9' }}
                        >
                          <Icon className="h-4 w-4 transition-colors duration-150"
                            style={{ color: isActive ? color : '#94a3b8' }} />
                        </div>

                        {!collapsed && (
                          <>
                            <span className="flex-1 truncate leading-tight text-[13px]">{label}</span>
                            {isActive && (
                              <span className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                                style={{ background: color, boxShadow: `0 0 6px ${color}80` }} />
                            )}
                          </>
                        )}
                      </>
                    )}
                  </NavLink>
                ))}
              </div>

            </div>
          ))}

          <div className="h-4" />
        </nav>

        {/* ── User footer ── */}
        <div className="p-3 flex-shrink-0 border-t border-slate-100">
          {collapsed ? (
            <div className="flex flex-col items-center gap-2">
              <div
                className="w-8 h-8 rounded-full flex items-center justify-center text-white font-bold text-xs"
                title={user?.full_name ?? 'Admin'}
                style={{
                  background: 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)',
                  boxShadow: '0 2px 8px rgba(99,102,241,0.4)',
                  letterSpacing: '0.05em',
                }}
              >
                {initials}
              </div>
              <button
                onClick={() => navigate('/')}
                title="Back to User Panel"
                className="p-1.5 rounded-lg transition-all text-slate-400 hover:text-indigo-600 hover:bg-indigo-50"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2.5 px-2.5 py-2.5 rounded-xl bg-slate-50 border border-slate-100">
              <div className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 text-white font-bold text-xs"
                style={{
                  background: 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)',
                  boxShadow: '0 2px 8px rgba(99,102,241,0.4)',
                  letterSpacing: '0.05em',
                }}>
                {initials}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[12px] font-semibold text-slate-800 truncate leading-tight">
                  {user?.full_name ?? 'Admin'}
                </p>
                <p className="text-[10px] leading-tight mt-0.5 font-medium" style={{ color: '#8b5cf6' }}>
                  Administrator
                </p>
              </div>
              <button onClick={() => navigate('/')} title="Back to User Panel"
                className="p-1.5 rounded-lg transition-all flex-shrink-0 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50">
                <ArrowLeft className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* ── Floating collapse / expand toggle ── */}
        <button
          onClick={toggle}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          style={{
            position:     'absolute',
            right:        -13,
            top:          72,
            width:        26,
            height:       26,
            borderRadius: '50%',
            background:   '#fff',
            border:       '1.5px solid #e2e8f0',
            boxShadow:    '0 2px 8px rgba(15,23,42,0.15)',
            display:      'flex',
            alignItems:   'center',
            justifyContent: 'center',
            cursor:       'pointer',
            zIndex:       20,
            transition:   'box-shadow 0.15s, background 0.15s',
          }}
          onMouseEnter={e => { e.currentTarget.style.background = '#eef2ff'; e.currentTarget.style.boxShadow = '0 4px 12px rgba(99,102,241,0.25)' }}
          onMouseLeave={e => { e.currentTarget.style.background = '#fff'; e.currentTarget.style.boxShadow = '0 2px 8px rgba(15,23,42,0.15)' }}
        >
          <ChevronLeft
            className="h-3.5 w-3.5 transition-transform duration-200"
            style={{
              color: '#6366f1',
              transform: collapsed ? 'rotate(180deg)' : 'rotate(0deg)',
            }}
          />
        </button>

      </aside>

      {/* ── Main content ── */}
      <div className="flex-1 flex flex-col min-h-0 overflow-y-auto">
        <div className="flex-1 flex flex-col min-h-0">
          <Outlet />
        </div>
      </div>

    </div>
  )
}
