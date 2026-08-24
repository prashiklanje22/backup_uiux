/**
 * Client-side menu index — what the ⌘K bar searches for navigation.
 *
 * Compiled from two sources:
 *   1. Every generated form's list page  →  /forms/<kebab>
 *   2. A small hand-curated list of static app routes (Inbox, My Applications,
 *      New Application, Dashboard) + admin routes (only surfaced when the
 *      caller has admin access).
 *
 * All work happens in the browser — zero backend round-trip. This is what
 * makes the ⌘K bar useful even when OpenSearch is off / the server-side
 * search feature is not enabled yet.
 */
import { GENERATED_ROUTES } from '../../generated/routes'

export type MenuEntry = {
  key:      string          // stable identifier (path)
  label:    string          // primary display text
  hint?:    string          // secondary text (e.g. module, code) shown greyed
  path:     string          // navigate() target
  group:    'Applications' | 'Forms' | 'Admin' | 'Reports' | 'Personal'
  keywords: string          // pre-computed lowercase blob for match — includes
                            // label + hint + kebab/snake variants of the code
}

/**
 * Every static route we want reachable via ⌘K. Admin routes are only included
 * when `isAdmin` is true (so a portal user searching "roles" doesn't see the
 * admin Roles screen they can't open).
 */
function staticEntries(isAdmin: boolean): MenuEntry[] {
  const personal: MenuEntry[] = [
    { key:'/',                    label:'Dashboard',        path:'/',                       group:'Personal', keywords:'dashboard home overview' },
    { key:'/inbox',               label:'My Inbox',         path:'/inbox',                  group:'Personal', keywords:'inbox my tasks assigned pending' },
    { key:'/applications',        label:'My Applications',  path:'/applications',           group:'Personal', keywords:'my applications submitted history list' },
    { key:'/applications/new',    label:'New Application',  path:'/applications/new',       group:'Personal', keywords:'new application create start begin workflow' },
  ]
  if (!isAdmin) return personal
  const admin: MenuEntry[] = [
    { key:'/admin',                label:'Admin Overview',    path:'/admin',                group:'Admin', keywords:'admin overview home' },
    { key:'/admin/entities',       label:'Entity Manager',    path:'/admin/entities',       group:'Admin', keywords:'entities entity tenant org organisation' },
    { key:'/admin/branches',       label:'Branch Manager',    path:'/admin/branches',       group:'Admin', keywords:'branches office location' },
    { key:'/admin/access',         label:'Access Control',    path:'/admin/access',         group:'Admin', keywords:'access control users roles permissions rbac' },
    { key:'/admin/security',       label:'Security',          path:'/admin/security',       group:'Admin', keywords:'security two-factor 2fa totp mfa authenticator' },
    { key:'/admin/masters',        label:'Master Data',       path:'/admin/masters',        group:'Admin', keywords:'masters master data reference lookup values' },
    { key:'/admin/field-library',  label:'Field Library',     path:'/admin/field-library',  group:'Admin', keywords:'field library reusable fields catalog' },
    { key:'/admin/db-designer',    label:'DB Designer',       path:'/admin/db-designer',    group:'Admin', keywords:'db designer database schema tables columns' },
    { key:'/admin/table-designer', label:'Form Designer',     path:'/admin/table-designer', group:'Admin', keywords:'form designer table builder layout' },
    { key:'/admin/lookups',        label:'Lookup Designer',   path:'/admin/lookups',        group:'Admin', keywords:'lookups sql views' },
    { key:'/admin/procedures',     label:'Procedures',        path:'/admin/procedures',     group:'Admin', keywords:'procedures stored proc computed sql' },
    { key:'/admin/form-rules',     label:'Form Rules',        path:'/admin/form-rules',     group:'Admin', keywords:'form rules validation events cascade' },
    { key:'/admin/modules',        label:'Module Manager',    path:'/admin/modules',        group:'Admin', keywords:'modules module manager' },
    { key:'/admin/stages',         label:'Stage Catalog',     path:'/admin/stages',         group:'Admin', keywords:'stages workflow catalog' },
    { key:'/admin/workflows',      label:'Workflow Designer', path:'/admin/workflows',      group:'Admin', keywords:'workflow designer approval routing' },
    { key:'/admin/stage-roles',    label:'Stage Roles',       path:'/admin/stage-roles',    group:'Admin', keywords:'stage roles routing rbac' },
    { key:'/admin/doc-types',      label:'Document Types',    path:'/admin/doc-types',      group:'Admin', keywords:'document types checklist' },
    { key:'/admin/dashboards',     label:'Dashboard Engine',  path:'/admin/dashboards',     group:'Admin', keywords:'dashboard engine kpi tiles' },
    { key:'/admin/reports',        label:'Report Builder',    path:'/admin/reports',        group:'Admin', keywords:'reports report builder sql grid' },
    { key:'/admin/integrations',   label:'Integrations',      path:'/admin/integrations',   group:'Admin', keywords:'integrations api webhook external' },
    { key:'/admin/dev-tools',      label:'Dev Tools',         path:'/admin/dev-tools',      group:'Admin', keywords:'dev tools generator migration diagnostics' },
    { key:'/admin/deploy',         label:'Deploy',            path:'/admin/deploy',         group:'Admin', keywords:'deploy release regenerate' },
    { key:'/admin/audit-trail',    label:'Audit Trail',       path:'/admin/audit-trail',    group:'Admin', keywords:'audit trail history log config tracking retention' },
    { key:'/admin/audit-activity', label:'Audit Activity',    path:'/admin/audit-activity', group:'Admin', keywords:'audit activity events log history changes' },
    { key:'/admin/notifications',  label:'Notifications',     path:'/admin/notifications',  group:'Admin', keywords:'notifications alerts email sms' },
    { key:'/admin/esign',          label:'E-Signing',         path:'/admin/esign',          group:'Admin', keywords:'esign e-sign signature signing' },
    { key:'/admin/doc-series',     label:'Document Series',   path:'/admin/doc-series',     group:'Admin', keywords:'document series numbering counter prefix' },
    { key:'/admin/custom-pages',   label:'Custom Pages',      path:'/admin/custom-pages',   group:'Admin', keywords:'custom pages jsx monaco' },
    { key:'/admin/code-master',    label:'Code Master',       path:'/admin/code-master',    group:'Admin', keywords:'code master reference groups' },
    { key:'/admin/platform',       label:'Platform',          path:'/admin/platform',       group:'Admin', keywords:'platform admin entities developer tools' },
  ]
  return [...personal, ...admin]
}

/**
 * Build the full menu index. Called once by the CmdK bar and re-used for
 * every keystroke — matching is a cheap substring test over the pre-computed
 * `keywords` blob.
 */
export function buildMenuIndex(opts: { isAdmin: boolean; extraForms?: any[] }): MenuEntry[] {
  const forms: MenuEntry[] = (GENERATED_ROUTES || []).map((r: any) => {
    const kebab = String(r.table_code || '').replace(/_/g, '-')
    const snake = String(r.table_code || '')
    const disp  = String(r.display_name || snake)
    const mod   = String(r.module_code || '')
    return {
      key:      r.list_path || `/forms/${kebab}`,
      label:    disp,
      hint:     mod ? mod : snake,
      path:     r.list_path || `/forms/${kebab}`,
      group:    'Forms' as const,
      keywords: `${disp} ${snake} ${kebab} ${mod}`.toLowerCase(),
    }
  })
  return [...staticEntries(opts.isAdmin), ...forms]
}

/**
 * Filter + rank menu entries against a query string. Ranking rules:
 *   1. Exact label match first
 *   2. Label starts-with match
 *   3. Label contains match
 *   4. Keyword-blob contains match (module code / kebab variants)
 * Cheap enough to run on every keystroke without debouncing (100s of entries).
 */
export function searchMenus(index: MenuEntry[], query: string, limit = 12): MenuEntry[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const scored: Array<[number, MenuEntry]> = []
  for (const e of index) {
    const label = e.label.toLowerCase()
    let score = 0
    if (label === q)                          score = 100
    else if (label.startsWith(q))             score = 80
    else if (label.includes(q))               score = 60
    else if (e.keywords.includes(q))          score = 40
    else continue
    scored.push([score, e])
  }
  scored.sort((a, b) => b[0] - a[0])
  return scored.slice(0, limit).map(x => x[1])
}
