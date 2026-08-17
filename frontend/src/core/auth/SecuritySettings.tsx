import React from 'react'
import { ShieldCheck } from 'lucide-react'
import MfaManager from './MfaManager'

/**
 * Security settings page (Admin → Access → Security). Thin wrapper around the
 * shared MfaManager, which is also used by the header 2FA modal.
 */
export default function SecuritySettings() {
  return (
    <div className="p-6 max-w-2xl space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-indigo-500" /> Security
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">Manage your two-factor authentication</p>
      </div>
      <div className="card p-5">
        <MfaManager />
      </div>
    </div>
  )
}
