import React, { useState, useEffect } from 'react'
import { Outlet, useLocation, useParams } from 'react-router-dom'
import Sidebar from './Sidebar'
import Header from './Header'
import GlobalSearch from './GlobalSearch'
import { DocChecklistPanel } from '../../components/DocChecklistPanel'
import { FileCheck, X, ChevronRight } from 'lucide-react'
import { GENERATED_ROUTES } from '../../generated/routes'

// Build a lookup: URL slug → table_code
// e.g. '/forms/budget-estimate' → 'budget_estimate'
const SLUG_TO_TABLE: any = {}
for (const r of GENERATED_ROUTES) {
  // list_path is like '/forms/budget-estimate'
  const slug = r.list_path.replace(/^\//, '').replace(/^forms\//, '')
  SLUG_TO_TABLE[slug] = r.table_code
}

/**
 * Detect if the current URL is a form record detail page.
 * Pattern: /forms/{slug}/{numeric-id}
 * Returns { tableCode, recordId } or null.
 */
function detectFormRecord(pathname) {
  // Remove leading slash, split
  const parts = pathname.replace(/^\//, '').split('/')
  // Need at least: forms / slug / id
  if (parts.length < 3) return null
  if (parts[0] !== 'forms') return null
  const slug = parts[1]
  const idStr = parts[2]
  // id must be numeric (not 'new')
  if (!/^\d+$/.test(idStr)) return null
  const tableCode = SLUG_TO_TABLE[slug]
  if (!tableCode) return null
  return { tableCode, recordId: parseInt(idStr, 10) }
}

export default function AppShell() {
  const location = useLocation()
  const [docDrawerOpen, setDocDrawerOpen] = useState(false)
  const [currentStage, setCurrentStage] = useState<any>(null)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [globalSearch, setGlobalSearch] = useState("")
  const [searchOpen, setSearchOpen] = useState(false)

useEffect(() => {

  const handleShortcut = (e: KeyboardEvent) => {

    if (e.ctrlKey && e.key.toLowerCase() === "f") {

      e.preventDefault()

      setSearchOpen(true)

    }

  }

  window.addEventListener("keydown", handleShortcut)

  return () => {
    window.removeEventListener("keydown", handleShortcut)
  }

}, [])
  // new added for search bar
const allForms = GENERATED_ROUTES.map(route => ({
    name: route.display_name,
    module: route.module_code,
    path: route.list_path,
}))
  // embed=1 → render ONLY the page content, no sidebar/header
  // Used when forms are opened inside an iframe in ApplicationDetail
  const isEmbed = new URLSearchParams(location.search).get('embed') === '1'
  if (isEmbed) {
    return (
      <div className="h-screen overflow-y-auto bg-white">
        <Outlet context={{ setDocStage: setCurrentStage }} />
      </div>
    )
  }

  const record = detectFormRecord(location.pathname)

  // Close drawer when navigating away from a form record; close mobile sidebar on any nav
  useEffect(() => {
    if (!record) setDocDrawerOpen(false)
    setSidebarOpen(false)
  }, [location.pathname])

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50">
      {/* Mobile sidebar backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-20 bg-black/40 md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      <Sidebar
        open={sidebarOpen}
        globalSearch={globalSearch}
      />
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <Header
          onMenuToggle={() => setSidebarOpen(v => !v)}
          globalSearch={globalSearch}
          setGlobalSearch={setGlobalSearch}
          //searchOpen={searchOpen}
          setSearchOpen={setSearchOpen}
        />

        {/* // new added for search bar */}
        <GlobalSearch
          open={searchOpen}
          search={globalSearch}
          setSearch={setGlobalSearch}
          forms={allForms}
          onClose={() => setSearchOpen(false)}
        />
        <main className="flex-1 overflow-y-auto">
          <Outlet context={{ setDocStage: setCurrentStage }} />
        </main>
      </div>

      {/* Floating Documents button — only visible on form record pages */}
      {record && (
        <>
          {/* Trigger button */}
          {!docDrawerOpen && (
            <button
              onClick={() => setDocDrawerOpen(true)}
              className="fixed right-0 top-1/2 -translate-y-1/2 z-40
                         bg-gradient-to-b from-indigo-600 to-violet-600
                         text-white shadow-lg hover:shadow-xl hover:from-indigo-500 hover:to-violet-500
                         transition-all duration-200 group"
              style={{ writingMode: 'vertical-rl', borderRadius: '8px 0 0 8px', padding: '14px 8px' }}
              title="Document Checklist"
            >
              <span className="flex flex-col items-center gap-2">
                <FileCheck className="h-4 w-4 flex-shrink-0" />
                <span className="text-[10px] font-semibold tracking-wide uppercase" style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}>
                  Documents
                </span>
              </span>
            </button>
          )}

          {/* Drawer panel */}
          {docDrawerOpen && (
            <div className="fixed inset-y-0 right-0 z-50 w-[420px] flex flex-col bg-white shadow-2xl border-l border-slate-200">
              {/* Drawer header */}
              <div className="flex items-center justify-between px-4 py-3 bg-gradient-to-r from-indigo-600 to-violet-600 text-white flex-shrink-0">
                <div className="flex items-center gap-2">
                  <FileCheck className="h-4 w-4" />
                  <span className="font-semibold text-sm">Document Checklist</span>
                </div>
                <button
                  onClick={() => setDocDrawerOpen(false)}
                  className="text-white/80 hover:text-white transition-colors rounded p-0.5 hover:bg-white/20"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Panel content */}
              <div className="flex-1 overflow-hidden">
                <DocChecklistPanel
                  tableCode={record.tableCode}
                  recordId={record.recordId}
                  currentStage={currentStage}
                  readOnly={false}
                  hideHeader={true}
                />
              </div>
            </div>
          )}

          {/* Backdrop */}
          {docDrawerOpen && (
            <div
              className="fixed inset-0 z-40 bg-black/20"
              onClick={() => setDocDrawerOpen(false)}
            />
          )}
        </>
      )}
    </div>
  )
}
