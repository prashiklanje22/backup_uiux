import React, { useState } from 'react'
import { ShieldCheck, X } from 'lucide-react'
import { useAuth } from './AuthContext'
import MfaManager from './MfaManager'

/**
 * A shield button for the app header that opens a 2FA setup modal. Lets any
 * logged-in app user (developer, entity admin, superuser) enrol/disable TOTP
 * from anywhere. Hidden for portal end-users (TOTP is app-users only).
 */
export default function HeaderMfaButton() {
  const { user } = useAuth()
  const [open, setOpen] = useState(false)

  if (user?.is_portal_user) return null

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        title="Two-factor authentication"
        aria-label="Two-factor authentication"
        className="p-2 rounded-xl transition-all"
        style={{ color: 'color-mix(in srgb, var(--strip-ink) 65%, transparent)', background: 'color-mix(in srgb, var(--strip-ink) 7%, transparent)' }}
        onMouseEnter={e => { e.currentTarget.style.background = 'color-mix(in srgb, var(--strip-ink) 14%, transparent)'; e.currentTarget.style.color = 'var(--strip-ink)' }}
        onMouseLeave={e => { e.currentTarget.style.background = 'color-mix(in srgb, var(--strip-ink) 7%, transparent)'; e.currentTarget.style.color = 'color-mix(in srgb, var(--strip-ink) 65%, transparent)' }}>
        <ShieldCheck style={{ width: 17, height: 17 }} />
      </button>

      {open && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4"
          style={{ background: 'rgba(15,23,42,0.55)' }}
          onMouseDown={e => { if (e.target === e.currentTarget) setOpen(false) }}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-indigo-500" />
                <span className="font-bold text-sm text-slate-800">Two-factor authentication</span>
              </div>
              <button onClick={() => setOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 max-h-[75vh] overflow-y-auto">
              <MfaManager />
            </div>
          </div>
        </div>
      )}
    </>
  )
}
