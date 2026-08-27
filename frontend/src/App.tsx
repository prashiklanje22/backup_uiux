import React from 'react'
import { BrowserRouter, Routes, Route, Navigate, useLocation, Link } from 'react-router-dom'
import { AuthProvider, useAuth } from './core/auth/AuthContext'
import { I18nProvider } from './core/i18n'
import { useTheme } from './core/context/ThemeContext'
import { Toaster } from 'sonner'
import {
  Table2, GitBranch, BarChart2, Plug, Database, Box,
  BookOpen, Layers, KeyRound, ShieldCheck, Wrench, PanelTop, FileText,
  List, Code2, Zap, Sparkles, FileCode2, ChevronRight, Hash, HardDrive,
} from 'lucide-react'
import HeaderFooterTemplate from './admin/ReportBuilder/HeaderFooterTemplate'

// Layout
import AppShell   from './core/layout/AppShell'
import AdminShell from './admin/AdminShell'

// Auth
import LoginPage from './core/auth/LoginPage'
import OidcCallbackPage from './core/auth/OidcCallbackPage'
import SecuritySettings from './core/auth/SecuritySettings'

// Main pages
import Dashboard from './pages/Dashboard'

// Admin pages
import TableList         from './admin/TableDesigner/TableList'
import TableEditor       from './admin/TableDesigner/TableEditor'
import FormBuilder       from './admin/FormBuilder/FormBuilder'
import MasterDataManager from './admin/MasterData/MasterDataManager'
import MasterHub         from './admin/MasterData/MasterHub'
import CustomMasterPage  from './admin/MasterData/CustomMasterPage'
import UserManagement from './admin/UserManagement/UserManagement'
import ReportList    from './admin/ReportBuilder/ReportList'
import ReportEditor  from './admin/ReportBuilder/ReportEditor'
import ReportRunner  from './admin/ReportBuilder/ReportRunner'
import ViewManager   from './admin/ReportBuilder/ViewManager'
// User-facing report runner (same component, user-context routing)
const UserReportRunner = ReportRunner
import WorkflowDesigner from './admin/WorkflowDesigner/WorkflowDesigner'
import PermissionsAdmin from './admin/Permissions/PermissionsAdmin'
import ModuleManager from './admin/ModuleManager/ModuleManager'
import RolesAdmin from './admin/Roles/RolesAdmin'
import FieldLibrary from './admin/FieldLibrary/FieldLibrary'
import DbDesigner from './admin/DbDesigner/DbDesigner'
import StageCatalog from './admin/StageManager/StageCatalog'
import FormAccessMatrix from './admin/FormAccess/FormAccessMatrix'
import AccessControl from './admin/AccessControl/AccessControl'
import StageRoles from './admin/StageRoles/StageRoles'
import DevTools from './admin/DevTools/DevTools'
import DashboardList    from './admin/DashboardEngine/DashboardList'
import DashboardBuilder from './admin/DashboardEngine/DashboardBuilder'
import DocChecklistAdmin from './admin/DocChecklist/DocChecklistAdmin'
import DocTypesAdmin from './admin/DocTypes/DocTypesAdmin'
import LookupDesigner from './admin/LookupDesigner/LookupDesigner'
import ProcedureManager from './admin/ProcedureManager/ProcedureManager'
import FormRules from './admin/FormRules/FormRules'
import IntegrationManager from './admin/IntegrationManager/IntegrationManager'
import CustomPagesList   from './admin/CustomPages/CustomPagesList'
import CustomPageEditor  from './admin/CustomPages/CustomPageEditor'
import EntityManager from './admin/OrgManager/EntityManager'
import BranchManager from './admin/OrgManager/BranchManager'
import DocumentSeries from './admin/DocumentSeries/DocumentSeries'
import DeployPage from './admin/Deploy/DeployPage'
import CodeMaster from './admin/CodeMaster/CodeMaster'
import AuditTrailAdmin from './admin/AuditTrail/AuditTrailAdmin'
import AuditActivity from './admin/AuditTrail/AuditActivity'
import EntityAccessControl from './portal/EntityAccessControl'
import PlatformAdmin from './admin/Platform/PlatformAdmin'
import NotificationsAdmin from './admin/Notifications/NotificationsAdmin'
import ESignSettings from './admin/ESign/ESignSettings'
import { CUSTOM_PAGE_ROUTES } from './custom-pages/_routes.js'
import InboxPage          from './pages/InboxPage'
import NewApplicationPage from './pages/NewApplicationPage'
import ApplicationWorkspace from './pages/ApplicationWorkspace'
import ApplicationDetail from './pages/ApplicationDetail'
import MyApplicationsPage from './pages/MyApplicationsPage'

// Auto-generated routes (updated by generator on each Generate action)
import { GENERATED_ROUTES } from './generated/routes'

// ─── Guards ───────────────────────────────────────────────────────────────────

function ProtectedRoute({ children }) {
  const { user, isLoading } = useAuth()
  const location = useLocation()
  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }
  if (!user) return <Navigate to="/login" state={{ from: location.pathname }} replace />
  return <>{children}</>
}

function AdminRoute({ children }) {
  const { user, isLoading, userType } = useAuth()
  if (isLoading) return null
  // Super admins and developer users can access the admin panel
  if (!user?.is_superuser && userType !== 'DEVELOPER') return <Navigate to="/" replace />
  return <>{children}</>
}

function PortalBlockedRoute({ children }) {
  // Portal users and entity admins cannot access the admin panel — redirect home
  const { user, isLoading, isPortalUser, isEntityAdmin } = useAuth()
  if (isLoading) return null
  if (isPortalUser || isEntityAdmin) return <Navigate to="/" replace />
  return <>{children}</>
}

// ─── Placeholder ──────────────────────────────────────────────────────────────

function ComingSoon({ module }) {
  return (
    <div className="p-6">
      <div className="card p-12 text-center">
        <p className="text-3xl mb-3">🚧</p>
        <p className="text-lg font-semibold text-slate-700">{module}</p>
        <p className="text-slate-400 text-sm mt-1">This module is under development</p>
      </div>
    </div>
  )
}

// ─── Admin Overview ───────────────────────────────────────────────────────────

const ADMIN_MODULES = [
  {
    label: 'Design',
    items: [
      { href: '/admin/masters',        icon: Database,    color: '#10b981', title: 'Master Data',      desc: 'Financial years, departments, budget heads',           toolCode: 'MASTER_DATA'      },
      { href: '/admin/field-library',  icon: BookOpen,    color: '#f59e0b', title: 'Field Library',    desc: 'Reusable field definitions across forms',              toolCode: 'FIELD_LIBRARY'    },
      { href: '/admin/db-designer',    icon: HardDrive,   color: '#10b981', title: 'DB Designer',      desc: 'Design tb_ tables and vw_ views from the field library', toolCode: 'DB_DESIGNER'     },
      { href: '/admin/table-designer', icon: Table2,      color: '#3b82f6', title: 'Form Designer',    desc: 'Define tables, columns and generate form code',        toolCode: 'TABLE_DESIGNER'   },
      { href: '/admin/lookups',        icon: List,        color: '#8b5cf6', title: 'Lookup Designer',  desc: 'Dropdown lists and reference data',                    toolCode: 'LOOKUPS'          },
      { href: '/admin/procedures',     icon: Code2,       color: '#06b6d4', title: 'Procedures',       desc: 'Stored procedures and computed fields',                toolCode: 'PROCEDURES'       },
      { href: '/admin/form-rules',     icon: Zap,         color: '#f97316', title: 'Form Rules',       desc: 'Conditional visibility, validation, events',           toolCode: 'FORM_RULES'       },
    ],
  },
  {
    label: 'Workflow & Approvals',
    items: [
      { href: '/admin/modules',     icon: Box,         color: '#6366f1', title: 'Module Manager',    desc: 'Enable modules, assign forms and workflows',   toolCode: 'MODULE_MANAGER'    },
      { href: '/admin/stages',      icon: Layers,      color: '#8b5cf6', title: 'Stage Catalog',     desc: 'Define approval stages and transitions',       toolCode: 'WORKFLOW_DESIGNER' },
      { href: '/admin/workflows',   icon: GitBranch,   color: '#10b981', title: 'Workflow Designer', desc: 'Configure multi-step approval workflows',      toolCode: 'WORKFLOW_DESIGNER' },
      { href: '/admin/stage-roles', icon: ShieldCheck, color: '#3b82f6', title: 'Stage Roles',       desc: 'Assign roles to approval stages',              toolCode: 'WORKFLOW_DESIGNER' },
      { href: '/admin/doc-types',   icon: FileText,    color: '#f59e0b', title: 'Doc Types',         desc: 'Document checklist types per stage',           toolCode: 'WORKFLOW_DESIGNER' },
    ],
  },
  {
    label: 'Access & Security',
    items: [
      { href: '/admin/access',    icon: KeyRound,    color: '#ef4444', title: 'Access Control', desc: 'Users, roles and form-level permissions in one place',          toolCode: 'ACCESS_CONTROL' },
      { href: '/admin/platform',  icon: ShieldCheck, color: '#7c3aed', title: 'Platform',       desc: 'Manage entities, entity admins and developer tool access' },
    ],
  },
  {
    label: 'Tools & Output',
    items: [
      { href: '/admin/dashboards',   icon: PanelTop,  color: '#ec4899', title: 'Dashboard Engine', desc: 'Build visual KPI dashboards',                              toolCode: 'DASHBOARD_ENGINE' },
      { href: '/admin/reports',      icon: BarChart2, color: '#f97316', title: 'Report Builder',   desc: 'SQL-powered reports on generated tables',                  toolCode: 'REPORT_BUILDER'   },
      { href: '/admin/integrations', icon: Plug,      color: '#06b6d4', title: 'Integrations',     desc: 'External API connections and webhooks',                    toolCode: 'INTEGRATIONS'     },
      { href: '/admin/dev-tools',    icon: Wrench,    color: '#64748b', title: 'Dev Tools',        desc: 'Code generator, migration tools, diagnostics',            toolCode: 'DEV_TOOLS'        },
      { href: '/admin/custom-pages', icon: FileCode2, color: '#7c3aed', title: 'Custom Pages',     desc: 'Full JSX pages with Monaco editor + AI assist',           toolCode: 'CUSTOM_PAGES'     },
      { href: '/admin/doc-series',   icon: Hash,      color: '#0891b2', title: 'Document Series',  desc: 'Auto-generated record numbers per form, per scope',       toolCode: 'DOC_SERIES'       },
    ],
  },
]

function AdminOverview() {
  const { user, toolCodes } = useAuth()
  const isDeveloper = !user?.is_superuser && user?.user_type === 'DEVELOPER'
  const allowed = new Set(toolCodes)

  const visibleModules = ADMIN_MODULES.map(g => ({
    ...g,
    items: g.items.filter(item => !isDeveloper || !item.toolCode || allowed.has(item.toolCode)),
  })).filter(g => g.items.length > 0)

  const totalModules = visibleModules.reduce((s, g) => s + g.items.length, 0)
  return (
    <div className="min-h-full" style={{ background: '#f1f5f9' }}>

      {/* Compact header bar */}
      <div className="relative overflow-hidden px-6 py-3 flex items-center justify-between gap-4"
        style={{ background: 'linear-gradient(135deg, #0f172a 0%, #1e1b4b 50%, #312e81 100%)' }}>
        <div className="absolute pointer-events-none" style={{ top: -40, right: -20, width: 180, height: 180, borderRadius: '50%', background: 'radial-gradient(circle, rgba(167,139,250,0.18), transparent 70%)' }} />

        <div className="relative flex items-center gap-3">
          <h1 className="text-base font-bold text-white leading-none">Platform Overview</h1>
          <span className="text-xs" style={{ color: 'rgba(196,181,253,0.55)' }}>·</span>
          <span className="text-xs" style={{ color: 'rgba(196,181,253,0.6)' }}>Admin Console</span>
        </div>

        <div className="relative flex items-center gap-2">
          <span className="text-xs px-2.5 py-1 rounded-lg font-medium" style={{ background: 'rgba(255,255,255,0.08)', color: 'rgba(196,181,253,0.85)' }}>
            {GENERATED_ROUTES.length} forms
          </span>
          <span className="text-xs px-2.5 py-1 rounded-lg font-medium" style={{ background: 'rgba(255,255,255,0.08)', color: 'rgba(196,181,253,0.85)' }}>
            {totalModules} tools
          </span>
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg" style={{ background: 'rgba(16,185,129,0.15)', border: '1px solid rgba(16,185,129,0.25)' }}>
            <span className="w-1.5 h-1.5 rounded-full" style={{ background: '#10b981', boxShadow: '0 0 5px rgba(16,185,129,0.8)' }} />
            <span className="text-xs font-medium" style={{ color: '#6ee7b7' }}>Live</span>
          </div>
        </div>
      </div>

      {/* Module groups */}
      <div className="p-6 space-y-8">
        {visibleModules.map(group => (
          <div key={group.label}>
            <div className="flex items-center gap-3 mb-4">
              <span className="text-xs font-bold uppercase tracking-[0.18em] text-slate-400">{group.label}</span>
              <div className="flex-1 h-px bg-slate-200" />
              <span className="text-xs text-slate-400">{group.items.length} tool{group.items.length !== 1 ? 's' : ''}</span>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3">
              {group.items.map(({ href, icon: Icon, color, title, desc }) => (
                <Link
                  key={href}
                  to={href}
                  className="group block bg-white rounded-xl border border-slate-200 hover:border-slate-300 hover:shadow-md transition-all duration-150 overflow-hidden"
                  style={{ borderLeftWidth: 3, borderLeftColor: color }}
                >
                  <div className="p-4">
                    <div className="flex items-start justify-between mb-3">
                      <div className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0"
                        style={{ background: `${color}18` }}>
                        <Icon className="h-4 w-4" style={{ color }} />
                      </div>
                      <ChevronRight className="h-4 w-4 text-slate-300 group-hover:text-slate-400 group-hover:translate-x-0.5 transition-all duration-150 mt-0.5" />
                    </div>
                    <p className="font-semibold text-slate-800 text-sm leading-tight mb-1">{title}</p>
                    <p className="text-xs text-slate-400 leading-snug">{desc}</p>
                  </div>
                  <div className="px-4 py-2 border-t border-slate-100 flex items-center"
                    style={{ background: '#fafafa' }}>
                    <span className="text-[11px] font-medium" style={{ color }}>Open →</span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

// ─── App ──────────────────────────────────────────────────────────────────────

export default function App() {
  const { theme } = useTheme()
  return (
    <AuthProvider>
    <I18nProvider>
      <Toaster position="top-right" richColors closeButton duration={3500} theme={theme === 'dark' ? 'dark' : 'light'} />
      <BrowserRouter basename={(import.meta.env.VITE_BASE_PATH ?? '').replace(/\/$/, '') || undefined}>
        <Routes>
          {/* Public */}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/oidc/callback" element={<OidcCallbackPage />} />

          {/* ── Admin ─────────────────────────────────────────────────────── */}
          <Route
            path="/admin"
            element={
              <ProtectedRoute>
                <AdminRoute>
                  <AdminShell />
                </AdminRoute>
              </ProtectedRoute>
            }
          >
            <Route index element={<AdminOverview />} />
            <Route path="table-designer"                        element={<TableList />} />
            <Route path="table-designer/new"                    element={<TableEditor />} />
            <Route path="table-designer/:tableCode"             element={<TableEditor />} />
            <Route path="table-designer/:tableCode/builder"     element={<FormBuilder />} />
            {/* Master Data — hub + individual builtin pages + custom masters */}
            <Route path="masters"                              element={<MasterHub />} />
            <Route path="masters/:builtinKey"                 element={<MasterDataManager />} />
            <Route path="masters/custom/:masterCode"          element={<CustomMasterPage />} />
            <Route path="modules"      element={<ModuleManager />} />
            <Route path="access"        element={<AccessControl />} />
            {/* Legacy routes — kept for bookmarks, redirect to combined page */}
            <Route path="users"         element={<AccessControl />} />
            <Route path="roles"         element={<AccessControl />} />
            <Route path="form-access"   element={<AccessControl />} />
            <Route path="field-library" element={<FieldLibrary />} />
            <Route path="db-designer"   element={<DbDesigner />} />
            <Route path="stages"        element={<StageCatalog />} />
            <Route path="roles-old"     element={<RolesAdmin />} />
            <Route path="stage-roles"   element={<StageRoles />} />
            <Route path="workflows"    element={<WorkflowDesigner />} />
            {/* Permissions merged into Access Control → Form Access tab */}
            <Route path="permissions"  element={<Navigate to="/admin/access" replace />} />
            <Route path="reports"             element={<ReportList />} />
            <Route path="reports/views"       element={<ViewManager />} />
            <Route path="reports/header-footer" element={<HeaderFooterTemplate />} />
            <Route path="reports/new"         element={<ReportEditor />} />
            <Route path="reports/:reportId"      element={<ReportEditor />} />
            <Route path="reports/:reportId/run"  element={<ReportRunner />} />
            <Route path="dashboards"               element={<DashboardList />} />
            <Route path="dashboards/:dashboardId"  element={<DashboardBuilder />} />
            <Route path="doc-checklist"            element={<DocChecklistAdmin />} />
            <Route path="doc-types"                element={<DocTypesAdmin />} />
            <Route path="lookups"                  element={<LookupDesigner />} />
            <Route path="procedures"               element={<ProcedureManager />} />
            <Route path="form-rules"               element={<FormRules />} />
            <Route path="form-rules/:formCode"     element={<FormRules />} />
            <Route path="integrations" element={<IntegrationManager />} />
            <Route path="dev-tools"    element={<DevTools />} />
            <Route path="custom-pages"           element={<CustomPagesList />} />
            <Route path="custom-pages/new"       element={<CustomPageEditor />} />
            <Route path="custom-pages/:pageCode" element={<CustomPageEditor />} />
            <Route path="entities"        element={<EntityManager />} />
            <Route path="branches"        element={<BranchManager />} />
            <Route path="doc-series"      element={<DocumentSeries />} />
            <Route path="code-master"     element={<CodeMaster />} />
            <Route path="audit-trail"     element={<AuditTrailAdmin />} />
            <Route path="audit-activity"  element={<AuditActivity />} />
            <Route path="deploy"          element={<DeployPage />} />
            <Route path="platform"        element={<PlatformAdmin />} />
            <Route path="security"        element={<SecuritySettings />} />
            <Route path="notifications"   element={<NotificationsAdmin />} />
            <Route path="esign"           element={<ESignSettings />} />
          </Route>

          {/* ── App ───────────────────────────────────────────────────────── */}
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <AppShell />
              </ProtectedRoute>
            }
          >
            <Route index element={<Dashboard />} />

            {/* ── Entity admin: portal user & role management ─────────────── */}
            <Route path="portal-access" element={<EntityAccessControl />} />

            {/* ── Inbox + Applications ────────────────────────────────────── */}
            <Route path="inbox"                       element={<InboxPage />} />
            <Route path="applications/new"            element={<NewApplicationPage />} />
            <Route path="applications/:appId"         element={<ApplicationDetail />} />
            <Route path="applications"                element={<MyApplicationsPage />} />

            {/* ── User-facing report runner ───────────────────────────────── */}
            <Route path="reports/:reportId" element={<UserReportRunner />} />

            {/* ── Custom Pages (physical .jsx files) ──────────────────────── */}
            {CUSTOM_PAGE_ROUTES.map(r => (
              <Route key={r.pageCode} path={r.path} element={<r.component />} />
            ))}

            {/* ── Auto-generated form routes ──────────────────────────────── */}
            {GENERATED_ROUTES.map(r => (
              <React.Fragment key={r.table_code}>
                <Route path={r.list_path}               element={<r.ListPage />} />
                <Route path={`${r.form_base_path}/new`} element={<r.FormPage />} />
                <Route path={`${r.form_base_path}/:id`} element={<r.FormPage />} />
              </React.Fragment>
            ))}

            {/* ── Module index pages (coming soon) ──────────────────────── */}
            <Route path="budget/*"      element={<ComingSoon module="Budget Management" />} />
            <Route path="sanction/*"    element={<ComingSoon module="Sanction Management" />} />
            <Route path="bill/*"        element={<ComingSoon module="Bill & Voucher" />} />
            <Route path="payment/*"     element={<ComingSoon module="Payment & Treasury" />} />
            <Route path="receipt/*"     element={<ComingSoon module="Receipt & Revenue" />} />
            <Route path="hrms/*"        element={<ComingSoon module="HRMS & Payroll" />} />
            <Route path="beneficiary/*" element={<ComingSoon module="Beneficiary Transfer" />} />
            <Route path="works/*"       element={<ComingSoon module="Works & Projects" />} />
            <Route path="procurement/*" element={<ComingSoon module="Procurement" />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </I18nProvider>
    </AuthProvider>
  )
}
