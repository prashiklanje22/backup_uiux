import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from './AuthContext'
import { Loader2, AlertCircle } from 'lucide-react'

/**
 * Landing page for the SSO redirect. The backend redirects here with the tokens
 * in the URL fragment (#access_token=...&refresh_token=...&user=<json>) — the
 * fragment never reaches a server, so it stays out of logs. We read it, persist
 * the session, then route into the app.
 */
export default function OidcCallbackPage() {
  const navigate = useNavigate()
  const { applySession } = useAuth()
  const [error, setError] = useState('')

  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.replace(/^#/, ''))
    const err = params.get('error')
    if (err) { setError(err); return }

    const access_token  = params.get('access_token')
    const refresh_token = params.get('refresh_token')
    const userRaw       = params.get('user')
    if (!access_token || !userRaw) { setError('Missing session data from SSO'); return }

    let user
    try { user = JSON.parse(userRaw) } catch { setError('Malformed SSO response'); return }

    // Clear the fragment so tokens don't linger in the address bar / history.
    window.history.replaceState(null, '', window.location.pathname + window.location.search)

    applySession({ access_token, refresh_token, user }).then((u) => {
      if (u.is_superuser || u.user_type === 'DEVELOPER') navigate('/admin', { replace: true })
      else navigate('/', { replace: true })
    }).catch(() => setError('Could not establish session'))
  }, [])

  return (
    <div className="min-h-screen flex items-center justify-center p-4"
      style={{ background: 'linear-gradient(145deg, #0f0c29 0%, #1e1b4b 30%, #302b63 65%, #4c1d95 100%)' }}>
      <div className="bg-white rounded-2xl px-8 py-10 text-center max-w-sm w-full shadow-xl">
        {error ? (
          <>
            <div className="w-12 h-12 rounded-full bg-red-50 flex items-center justify-center mx-auto mb-4">
              <AlertCircle className="h-6 w-6 text-red-500" />
            </div>
            <h2 className="text-base font-bold text-slate-900 mb-1">Sign-in failed</h2>
            <p className="text-sm text-slate-500 mb-5">{error}</p>
            <button onClick={() => navigate('/login', { replace: true })}
              className="text-sm font-bold text-indigo-600 hover:text-indigo-700">
              ← Back to login
            </button>
          </>
        ) : (
          <>
            <Loader2 className="h-8 w-8 animate-spin text-indigo-500 mx-auto mb-4" />
            <p className="text-sm font-medium text-slate-600">Completing sign-in…</p>
          </>
        )}
      </div>
    </div>
  )
}
