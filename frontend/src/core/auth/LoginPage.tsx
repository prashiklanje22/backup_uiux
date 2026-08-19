import React, { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from './AuthContext'
import client from '../api/client'
import { useI18n } from '../i18n'
import {
  Loader2, Eye, EyeOff, Zap, Sparkles,
  ShieldCheck, BarChart2, Layers, AlertCircle, Lock, User, KeyRound, Smartphone,
} from 'lucide-react'

const API_BASE = (import.meta.env.VITE_API_BASE as string) || '/api'

const QUICK_LOGINS = [
  { id: 'admin',     pwd: 'admin@123',  label: 'Admin',     color: '#8b5cf6' },
  { id: 'vg.entity', pwd: 'entity@123', label: 'VG Entity', color: '#0ea5e9' },
  { id: 'ho.user1',  pwd: 'branch@123', label: 'HO User 1', color: '#10b981' },
  { id: 'ho.user2',  pwd: 'branch@123', label: 'HO User 2', color: '#f59e0b' },
]

export default function LoginPage() {
  const [loginId,     setLoginId]     = useState('')
  const [password,    setPassword]    = useState('')
  const [error,       setError]       = useState('')
  const [loading,     setLoading]     = useState(false)
  const [activeQuick, setActiveQuick] = useState<any>(null)
  const [showPwd,     setShowPwd]     = useState(false)
  const [cfg,         setCfg]         = useState<any>(null)
  // MFA step: null (password) | 'verify' (enter code) | 'enroll' (scan QR + confirm)
  const [mfaMode,     setMfaMode]     = useState<null | 'verify' | 'enroll'>(null)
  const [mfaToken,    setMfaToken]    = useState('')
  const [mfaCode,     setMfaCode]     = useState('')
  const [enrollData,  setEnrollData]  = useState<any>(null)
  const { login, applySession } = useAuth()
  const { t } = useI18n()
  const navigate     = useNavigate()

  // Ask the server how login should behave (local vs SSO, MFA on/off).
  useEffect(() => {
    client.get('/auth/config').then(r => setCfg(r.data)).catch(() => setCfg({
      auth_mode: 'local', local_login_allowed: true, oidc_enabled: false,
    }))
  }, [])

  const routeAfterLogin = (userData) => {
    if (userData.is_superuser || userData.user_type === 'DEVELOPER') navigate('/admin')
    else navigate('/')
  }

  const beginEnroll = async (token) => {
    const res = await client.post('/auth/mfa/setup', { mfa_token: token })
    setEnrollData(res.data)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const r = await login(loginId, password)
      if (r?.mfaRequired) {
        setMfaToken(r.mfaToken)
        setMfaCode('')
        if (r.mfaSetupRequired) { await beginEnroll(r.mfaToken); setMfaMode('enroll') }
        else setMfaMode('verify')
        return
      }
      routeAfterLogin(r)
    } catch (err) {
      setError(err.response?.data?.detail || t('login_failed'))
    } finally {
      setLoading(false)
    }
  }

  const handleMfa = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const url = mfaMode === 'enroll' ? '/auth/mfa/confirm' : '/auth/mfa/verify'
      const res = await client.post(url, { mfa_token: mfaToken, code: mfaCode })
      const userData = await applySession(res.data)
      routeAfterLogin(userData)
    } catch (err) {
      setError(err.response?.data?.detail || t('mfa_incorrect'))
    } finally {
      setLoading(false)
    }
  }

  const cancelMfa = () => {
    setMfaMode(null); setMfaToken(''); setMfaCode(''); setEnrollData(null); setError('')
  }

  const ssoLogin = () => { window.location.href = `${API_BASE}/auth/oidc/login` }

  const handleQuickLogin = (u) => {
    setLoginId(u.id)
    setPassword(u.pwd)
    setActiveQuick(u.id)
    setError('')
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 relative overflow-hidden"
      style={{ background: 'linear-gradient(145deg, #0f0c29 0%, #1e1b4b 30%, #302b63 65%, #4c1d95 100%)' }}>

      {/* ── Background decorative orbs ── */}
      <div className="absolute pointer-events-none"
        style={{ top: '-10%', left: '-5%', width: 500, height: 500, borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(99,102,241,0.18), transparent 65%)' }} />
      <div className="absolute pointer-events-none"
        style={{ bottom: '-10%', right: '-5%', width: 600, height: 600, borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(139,92,246,0.2), transparent 65%)' }} />
      <div className="absolute pointer-events-none"
        style={{ top: '50%', left: '50%', transform: 'translate(-50%,-50%)', width: 800, height: 800, borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(67,56,202,0.1), transparent 60%)' }} />

      {/* ── Subtle dot-grid overlay ── */}
      <div className="absolute inset-0 pointer-events-none"
        style={{ opacity: 0.06,
          backgroundImage: 'radial-gradient(circle, rgba(255,255,255,0.8) 1px, transparent 1px)',
          backgroundSize: '28px 28px' }} />

      {/* ── Login card ── */}
      <div className="relative w-full max-w-[420px] rounded-3xl overflow-hidden"
        style={{ boxShadow: '0 32px 80px rgba(0,0,0,0.5), 0 0 0 1px rgba(255,255,255,0.06)' }}>

        {/* ══ Gradient header ══════════════════════════════════════════════ */}
        <div className="relative overflow-hidden px-8 pt-9 pb-10"
          style={{ background: 'linear-gradient(135deg, #1e1b4b 0%, #3730a3 35%, #6366f1 70%, #8b5cf6 100%)' }}>

          {/* Header orbs */}
          <div className="absolute pointer-events-none"
            style={{ top: -50, right: -50, width: 200, height: 200, borderRadius: '50%',
              background: 'radial-gradient(circle, rgba(167,139,250,0.35), transparent 70%)' }} />
          <div className="absolute pointer-events-none"
            style={{ bottom: -30, left: -30, width: 160, height: 160, borderRadius: '50%',
              background: 'radial-gradient(circle, rgba(99,102,241,0.3), transparent 70%)' }} />

          {/* Logo + platform name */}
          <div className="relative flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0"
              style={{ background: 'rgba(255,255,255,0.15)', border: '1px solid rgba(255,255,255,0.25)', backdropFilter: 'blur(8px)' }}>
              <Sparkles style={{ width: 20, height: 20, color: '#fff' }} />
            </div>
            <div>
              <img src={`${import.meta.env.BASE_URL}logo.png`} alt="GFP" className="h-5 w-auto object-contain"
                onError={e => { e.currentTarget.style.display = 'none' }} />
              <p className="text-white font-extrabold text-sm leading-none hidden" id="logo-fb">GFP Platform</p>
            </div>
            {/* Live badge */}
            <div className="ml-auto flex items-center gap-1.5 px-2.5 py-1 rounded-full"
              style={{ background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.18)' }}>
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"
                style={{ boxShadow: '0 0 6px rgba(52,211,153,0.9)' }} />
              <span className="text-[10px] font-bold text-white/70 tracking-wider">LIVE</span>
            </div>
          </div>

          {/* Welcome text */}
          <div className="relative">
            <p className="text-indigo-200/70 text-xs font-bold uppercase tracking-[0.18em] mb-2">
              {t('login_platform_label')}
            </p>
            <h1 className="text-3xl font-extrabold text-white leading-tight tracking-tight mb-2">
              {t('login_welcome')}
            </h1>
            <p className="text-indigo-200/75 text-sm leading-relaxed">
              {t('login_tagline')}
            </p>
          </div>

          {/* Wave bottom edge */}
          <div className="absolute bottom-0 left-0 right-0 pointer-events-none overflow-hidden leading-none"
            style={{ lineHeight: 0 }}>
            <svg viewBox="0 0 420 24" preserveAspectRatio="none"
              style={{ display: 'block', width: '100%', height: 24 }}>
              <path d="M0,0 C140,24 280,24 420,0 L420,24 L0,24 Z" fill="white" />
            </svg>
          </div>
        </div>

        {/* ══ White form body ════════════════════════════════════════════════ */}
        <div className="bg-white px-8 pt-6 pb-8">

        {mfaMode ? (
          /* ══ MFA step (verify existing / enrol new) ══════════════════════ */
          <div>
            <div className="flex items-center gap-2.5 mb-4">
              <div className="w-9 h-9 rounded-xl flex items-center justify-center"
                style={{ background: '#eef2ff' }}>
                {mfaMode === 'enroll'
                  ? <Smartphone style={{ width: 18, height: 18, color: '#6366f1' }} />
                  : <KeyRound   style={{ width: 18, height: 18, color: '#6366f1' }} />}
              </div>
              <div>
                <h2 className="text-base font-extrabold text-slate-900 leading-tight">
                  {mfaMode === 'enroll' ? t('mfa_enroll_title') : t('mfa_verify_title')}
                </h2>
                <p className="text-xs text-slate-500">
                  {mfaMode === 'enroll'
                    ? t('mfa_enroll_hint')
                    : t('mfa_verify_hint')}
                </p>
              </div>
            </div>

            {error && (
              <div className="mb-4 flex items-start gap-2.5 px-4 py-3 rounded-xl text-sm text-red-700"
                style={{ background: '#fef2f2', border: '1px solid #fecaca' }}>
                <AlertCircle style={{ width: 15, height: 15, marginTop: 2, flexShrink: 0 }} />
                <span>{error}</span>
              </div>
            )}

            {mfaMode === 'enroll' && enrollData && (
              <div className="mb-4 p-4 rounded-2xl text-center" style={{ background: '#f8fafc', border: '1px solid #f1f5f9' }}>
                {enrollData.qr && (
                  <img src={enrollData.qr} alt="Scan this QR code"
                    className="mx-auto rounded-lg bg-white p-2" style={{ width: 168, height: 168 }} />
                )}
                <p className="text-[11px] text-slate-500 mt-3">
                  Can't scan? Enter this key manually:
                </p>
                <code className="block mt-1 text-xs font-mono font-bold text-slate-700 break-all">
                  {enrollData.secret}
                </code>
              </div>
            )}

            <form onSubmit={handleMfa} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-[0.12em]">
                  {t('mfa_code_label')}
                </label>
                <input
                  type="text" inputMode="numeric" autoComplete="one-time-code"
                  value={mfaCode}
                  onChange={e => setMfaCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000" required autoFocus
                  className="w-full px-4 rounded-xl border text-slate-900 text-center text-xl font-bold tracking-[0.4em] outline-none transition-all"
                  style={{ height: 52, background: '#f8fafc', borderColor: '#e2e8f0' }}
                  onFocus={e => { e.currentTarget.style.borderColor = '#6366f1'; e.currentTarget.style.background = '#fff' }}
                  onBlur={e => { e.currentTarget.style.borderColor = '#e2e8f0'; e.currentTarget.style.background = '#f8fafc' }}
                />
              </div>
              <button type="submit" disabled={loading || mfaCode.length !== 6}
                className="w-full flex items-center justify-center gap-2 text-sm font-bold text-white rounded-xl transition-all disabled:opacity-60 mt-2"
                style={{ height: 48, background: 'linear-gradient(135deg, #3730a3 0%, #6366f1 50%, #8b5cf6 100%)',
                  boxShadow: '0 4px 18px rgba(99,102,241,0.45)' }}>
                {loading
                  ? <><Loader2 style={{ width: 16, height: 16 }} className="animate-spin" /> {t('mfa_verifying')}</>
                  : mfaMode === 'enroll' ? <>{t('mfa_enroll_button')}</> : <>{t('mfa_verify_button')}</>}
              </button>
            </form>

            <button type="button" onClick={cancelMfa}
              className="w-full text-center text-xs text-slate-400 hover:text-slate-600 mt-4 transition-colors">
              {t('mfa_back_to_login')}
            </button>
          </div>
        ) : (
        <>

          {/* Dev quick-login strip */}
          <div className="mb-5 p-3 rounded-2xl" style={{ background: '#f8fafc', border: '1px solid #f1f5f9' }}>
            <div className="flex items-center gap-1.5 mb-2.5">
              <Zap style={{ width: 11, height: 11, color: '#f59e0b' }} />
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.15em]">
                {t('login_quick_dev')}
              </p>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {QUICK_LOGINS.map(u => (
                <button key={u.id} type="button" onClick={() => handleQuickLogin(u)}
                  className="py-1.5 rounded-xl text-[11px] font-bold transition-all"
                  style={activeQuick === u.id ? {
                    background: u.color,
                    color: '#fff',
                    boxShadow: `0 3px 10px ${u.color}55`,
                    transform: 'translateY(-1px)',
                  } : {
                    background: '#fff',
                    color: '#64748b',
                    border: '1px solid #e2e8f0',
                  }}>
                  {u.label}
                </button>
              ))}
            </div>
          </div>

          {/* Error banner */}
          {error && (
            <div className="mb-5 flex items-start gap-2.5 px-4 py-3 rounded-xl text-sm text-red-700"
              style={{ background: '#fef2f2', border: '1px solid #fecaca' }}>
              <AlertCircle style={{ width: 15, height: 15, marginTop: 2, flexShrink: 0 }} />
              <span>{error}</span>
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-4">

            {/* Login ID */}
            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-[0.12em]">
                {t('login_id_label')}
              </label>
              <div className="relative">
                <User className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                  style={{ width: 15, height: 15 }} />
                <input
                  type="text" value={loginId}
                  onChange={e => { setLoginId(e.target.value); setActiveQuick(null) }}
                  placeholder={t('login_id_placeholder')}
                  required autoFocus
                  className="w-full pl-10 pr-4 rounded-xl border text-slate-900 text-sm placeholder:text-slate-400 outline-none transition-all"
                  style={{ height: 46, background: '#f8fafc', borderColor: '#e2e8f0' }}
                  onFocus={e => {
                    e.currentTarget.style.borderColor = '#6366f1'
                    e.currentTarget.style.boxShadow   = '0 0 0 3px rgba(99,102,241,0.1)'
                    e.currentTarget.style.background  = '#fff'
                  }}
                  onBlur={e => {
                    e.currentTarget.style.borderColor = '#e2e8f0'
                    e.currentTarget.style.boxShadow   = 'none'
                    e.currentTarget.style.background  = '#f8fafc'
                  }}
                />
              </div>
            </div>

            {/* Password */}
            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-[0.12em]">
                {t('login_password_label')}
              </label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                  style={{ width: 14, height: 14 }} />
                <input
                  type={showPwd ? 'text' : 'password'} value={password}
                  onChange={e => { setPassword(e.target.value); setActiveQuick(null) }}
                  placeholder={t('login_password_placeholder')}
                  required
                  className="w-full pl-10 pr-12 rounded-xl border text-slate-900 text-sm placeholder:text-slate-400 outline-none transition-all"
                  style={{ height: 46, background: '#f8fafc', borderColor: '#e2e8f0' }}
                  onFocus={e => {
                    e.currentTarget.style.borderColor = '#6366f1'
                    e.currentTarget.style.boxShadow   = '0 0 0 3px rgba(99,102,241,0.1)'
                    e.currentTarget.style.background  = '#fff'
                  }}
                  onBlur={e => {
                    e.currentTarget.style.borderColor = '#e2e8f0'
                    e.currentTarget.style.boxShadow   = 'none'
                    e.currentTarget.style.background  = '#f8fafc'
                  }}
                />
                <button type="button" onClick={() => setShowPwd(v => !v)} tabIndex={-1}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-slate-600 transition-colors">
                  {showPwd
                    ? <EyeOff style={{ width: 15, height: 15 }} />
                    : <Eye    style={{ width: 15, height: 15 }} />}
                </button>
              </div>
            </div>

            {/* Sign In button */}
            <button type="submit" disabled={loading}
              className="w-full flex items-center justify-center gap-2 text-sm font-bold text-white rounded-xl transition-all disabled:opacity-70 mt-2"
              style={{
                height: 48,
                background: 'linear-gradient(135deg, #3730a3 0%, #6366f1 50%, #8b5cf6 100%)',
                boxShadow: '0 4px 18px rgba(99,102,241,0.45)',
              }}
              onMouseEnter={e => { if (!loading) e.currentTarget.style.boxShadow = '0 6px 26px rgba(99,102,241,0.65)' }}
              onMouseLeave={e => { e.currentTarget.style.boxShadow = '0 4px 18px rgba(99,102,241,0.45)' }}>
              {loading
                ? <><Loader2 style={{ width: 16, height: 16 }} className="animate-spin" /> {t('login_signing_in')}</>
                : <>{t('login_sign_in')}</>
              }
            </button>
          </form>

          {/* SSO / OIDC */}
          {cfg?.oidc_enabled && (
            <>
              <div className="flex items-center gap-3 my-5">
                <div className="flex-1 h-px bg-slate-200" />
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.15em]">{t('login_or')}</span>
                <div className="flex-1 h-px bg-slate-200" />
              </div>
              <button type="button" onClick={ssoLogin}
                className="w-full flex items-center justify-center gap-2 text-sm font-bold rounded-xl transition-all"
                style={{ height: 48, background: '#fff', color: '#3730a3', border: '1.5px solid #c7d2fe' }}
                onMouseEnter={e => { e.currentTarget.style.background = '#eef2ff' }}
                onMouseLeave={e => { e.currentTarget.style.background = '#fff' }}>
                <ShieldCheck style={{ width: 16, height: 16 }} /> {t('login_sso')}
              </button>
            </>
          )}

          <p className="text-center text-slate-400 text-xs mt-6">
            {t('login_footer')}
          </p>
        </>
        )}
        </div>

      </div>
    </div>
  )
}
