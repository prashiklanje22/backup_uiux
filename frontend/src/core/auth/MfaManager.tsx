import React, { useEffect, useState } from 'react'
import client from '../api/client'
import {
  ShieldCheck, ShieldAlert, Smartphone, Loader2, CheckCircle2, AlertCircle, Lock,
} from 'lucide-react'

/**
 * Reusable TOTP enable/disable card. Uses the caller's Bearer token, so it works
 * for ANY logged-in app user (developer, entity admin, superuser). Rendered both
 * on the /admin/security page and inside the header 2FA modal.
 */
export default function MfaManager({ onChanged }: { onChanged?: () => void }) {
  const [cfg,     setCfg]     = useState<any>(null)
  const [me,      setMe]      = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [error,   setError]   = useState('')
  const [busy,    setBusy]    = useState(false)

  const [enroll,  setEnroll]  = useState<any>(null)   // {qr, secret}
  const [code,    setCode]    = useState('')
  const [ok,      setOk]      = useState('')

  const [disabling, setDisabling] = useState(false)
  const [disCode,   setDisCode]   = useState('')

  const refresh = async () => {
    const [c, m] = await Promise.all([
      client.get('/auth/config').then(r => r.data),
      client.get('/auth/me').then(r => r.data),
    ])
    setCfg(c); setMe(m)
    onChanged?.()
  }

  useEffect(() => {
    refresh().catch(() => setError('Could not load security settings')).finally(() => setLoading(false))
  }, [])

  const startEnroll = async () => {
    setError(''); setOk(''); setBusy(true)
    try {
      const res = await client.post('/auth/mfa/setup', {})
      setEnroll(res.data); setCode('')
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Could not start setup')
    } finally { setBusy(false) }
  }

  const confirmEnroll = async (e) => {
    e.preventDefault()
    setError(''); setBusy(true)
    try {
      await client.post('/auth/mfa/confirm', { code })
      setEnroll(null); setCode(''); setOk('Two-factor authentication is now enabled.')
      await refresh()
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Incorrect code')
    } finally { setBusy(false) }
  }

  const disable = async (e) => {
    e.preventDefault()
    setError(''); setBusy(true)
    try {
      await client.post('/auth/mfa/disable', { code: disCode })
      setDisabling(false); setDisCode(''); setOk('Two-factor authentication has been disabled.')
      await refresh()
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Incorrect code')
    } finally { setBusy(false) }
  }

  if (loading) {
    return <div className="flex items-center justify-center py-10 text-slate-400 gap-2">
      <Loader2 className="h-5 w-5 animate-spin" /><span className="text-sm">Loading…</span>
    </div>
  }

  const serverMfaOn = !!cfg?.mfa_enabled
  const enabled     = !!me?.mfa_enabled
  const mandatory   = !!me?.mfa_required

  return (
    <div className="space-y-4">
      {ok && (
        <div className="flex items-start gap-2.5 px-4 py-3 rounded-xl text-sm text-emerald-700 bg-emerald-50 border border-emerald-200">
          <CheckCircle2 className="h-4 w-4 mt-0.5 flex-shrink-0" /><span>{ok}</span>
        </div>
      )}
      {error && (
        <div className="flex items-start gap-2.5 px-4 py-3 rounded-xl text-sm text-red-700 bg-red-50 border border-red-200">
          <AlertCircle className="h-4 w-4 mt-0.5 flex-shrink-0" /><span>{error}</span>
        </div>
      )}

      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
          style={{ background: enabled ? '#ecfdf5' : '#eef2ff' }}>
          {enabled
            ? <ShieldCheck className="h-5 w-5 text-emerald-500" />
            : <Smartphone className="h-5 w-5 text-indigo-500" />}
        </div>
        <div className="flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-sm font-bold text-slate-900">Authenticator app (TOTP)</h2>
            {enabled
              ? <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">ENABLED</span>
              : <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-500">OFF</span>}
            {mandatory && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-700">REQUIRED</span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Adds a 6-digit code from Google / Microsoft Authenticator or Authy at login.
          </p>

          {!serverMfaOn && (
            <div className="mt-3 flex items-start gap-2 text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
              <ShieldAlert className="h-3.5 w-3.5 mt-0.5 flex-shrink-0" />
              Two-factor authentication is not enabled on this server.
            </div>
          )}

          {/* ── Enable flow ── */}
          {serverMfaOn && !enabled && !enroll && (
            <button onClick={startEnroll} disabled={busy}
              className="btn-primary mt-4 flex items-center gap-1.5 disabled:opacity-60">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Smartphone className="h-4 w-4" />}
              Enable two-factor
            </button>
          )}

          {serverMfaOn && !enabled && enroll && (
            <div className="mt-4 p-4 rounded-2xl bg-slate-50 border border-slate-100">
              <p className="text-xs font-semibold text-slate-600 mb-2">1. Scan this QR in your authenticator app</p>
              {enroll.qr && <img src={enroll.qr} alt="QR code" className="rounded-lg bg-white p-2" style={{ width: 168, height: 168 }} />}
              <p className="text-[11px] text-slate-500 mt-3">Or enter this key manually:</p>
              <code className="block text-xs font-mono font-bold text-slate-700 break-all">{enroll.secret}</code>
              <form onSubmit={confirmEnroll} className="mt-4 space-y-3">
                <p className="text-xs font-semibold text-slate-600">2. Enter the 6-digit code</p>
                <input value={code} inputMode="numeric" autoFocus
                  onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  className="w-40 h-11 px-3 rounded-xl border border-slate-200 text-center text-lg font-bold tracking-[0.3em] outline-none focus:border-indigo-400" />
                <div className="flex items-center gap-2">
                  <button type="submit" disabled={busy || code.length !== 6}
                    className="btn-primary disabled:opacity-60">
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Verify & enable'}
                  </button>
                  <button type="button" onClick={() => { setEnroll(null); setError('') }}
                    className="btn-secondary">Cancel</button>
                </div>
              </form>
            </div>
          )}

          {/* ── Disable flow ── */}
          {enabled && !mandatory && !disabling && (
            <button onClick={() => { setDisabling(true); setError(''); setOk('') }}
              className="btn-secondary mt-4 flex items-center gap-1.5 text-red-600 border-red-200 hover:bg-red-50">
              <Lock className="h-4 w-4" /> Disable two-factor
            </button>
          )}
          {enabled && mandatory && (
            <p className="mt-3 text-xs text-amber-700">
              Two-factor is mandatory for your account and can't be turned off.
            </p>
          )}
          {enabled && disabling && (
            <form onSubmit={disable} className="mt-4 p-4 rounded-2xl bg-red-50 border border-red-100 space-y-3">
              <p className="text-xs font-semibold text-slate-600">Enter a current code to confirm</p>
              <input value={disCode} inputMode="numeric" autoFocus
                onChange={e => setDisCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                className="w-40 h-11 px-3 rounded-xl border border-slate-200 text-center text-lg font-bold tracking-[0.3em] outline-none focus:border-red-400" />
              <div className="flex items-center gap-2">
                <button type="submit" disabled={busy || disCode.length !== 6}
                  className="btn-primary bg-red-600 hover:bg-red-700 disabled:opacity-60">
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Confirm disable'}
                </button>
                <button type="button" onClick={() => { setDisabling(false); setDisCode('') }}
                  className="btn-secondary">Cancel</button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
