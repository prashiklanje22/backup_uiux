import React from 'react'
import { useNavigate } from 'react-router-dom'
import { LogOut, Menu, Bell, ChevronDown } from 'lucide-react'
import { useAuth } from '../auth/AuthContext'

export default function Header({ onMenuToggle }) {
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  const handleLogout = () => {
    logout()
    navigate('/login')
  }

  const initials = user?.full_name
    ?.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase() ?? '?'

  return (
    <header className="h-14 flex items-center justify-between px-4 sm:px-5 flex-shrink-0 z-10 relative overflow-hidden"
      style={{
        background: 'var(--form-header-bg)',
        boxShadow: 'var(--form-header-shadow)',
      }}>

      {/* Subtle inner highlight orb */}
      <div className="absolute pointer-events-none"
        style={{ top: -30, right: '30%', width: 180, height: 180, borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(255,255,255,0.06), transparent 70%)' }} />

      {/* ── Left: mobile hamburger ── */}
      <button
        className="md:hidden p-2 rounded-xl transition-all"
        style={{ color: 'rgba(255,255,255,0.8)', background: 'rgba(255,255,255,0.08)' }}
        onClick={onMenuToggle}
        onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.15)'}
        onMouseLeave={e => e.currentTarget.style.background = 'rgba(255,255,255,0.08)'}
        aria-label="Toggle menu">
        <Menu className="h-5 w-5" />
      </button>

      {/* ── Left: desktop spacer / brand hint ── */}
      <div className="hidden md:flex items-center gap-2">
        <span className="text-[10px] font-bold tracking-[0.2em] text-white/40 uppercase select-none">
          GFP Platform
        </span>
      </div>

      {/* ── Right: actions ── */}
      <div className="flex items-center gap-1.5">

        {/* Bell */}
        <button
          className="relative p-2 rounded-xl transition-all"
          style={{ color: 'rgba(255,255,255,0.65)', background: 'rgba(255,255,255,0.07)' }}
          onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.14)'; e.currentTarget.style.color = '#fff' }}
          onMouseLeave={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.07)'; e.currentTarget.style.color = 'rgba(255,255,255,0.65)' }}>
          <Bell style={{ width: 17, height: 17 }} />
        </button>

        {/* Divider */}
        <div className="w-px h-5 mx-1" style={{ background: 'rgba(255,255,255,0.15)' }} />

        {/* User pill */}
        <div className="flex items-center gap-2.5 pl-1.5 pr-3 py-1.5 rounded-xl cursor-default transition-all"
          style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.12)' }}
          onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.14)'}
          onMouseLeave={e => e.currentTarget.style.background = 'rgba(255,255,255,0.08)'}>

          {/* Avatar */}
          <div className="w-7 h-7 rounded-full flex items-center justify-center text-white text-[11px] font-bold flex-shrink-0"
            style={{
              background: 'linear-gradient(135deg, rgba(255,255,255,0.3), rgba(255,255,255,0.15))',
              border: '1.5px solid rgba(255,255,255,0.35)',
              letterSpacing: '0.04em',
            }}>
            {initials}
          </div>

          {/* Name */}
          <div className="hidden sm:block">
            <p className="text-[13px] font-semibold text-white leading-tight">{user?.full_name}</p>
            {user?.is_superuser ? (
              <p className="text-[10px] font-bold leading-tight" style={{ color: '#c4b5fd' }}>Superuser</p>
            ) : (
              <p className="text-[10px] leading-tight" style={{ color: 'rgba(255,255,255,0.5)' }}>
                {user?.role ?? 'User'}
              </p>
            )}
          </div>
        </div>

        {/* Logout */}
        <button onClick={handleLogout}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[13px] font-semibold transition-all"
          style={{ color: 'rgba(255,255,255,0.65)', background: 'transparent' }}
          onMouseEnter={e => {
            e.currentTarget.style.background = 'rgba(239,68,68,0.18)'
            e.currentTarget.style.color = '#fca5a5'
          }}
          onMouseLeave={e => {
            e.currentTarget.style.background = 'transparent'
            e.currentTarget.style.color = 'rgba(255,255,255,0.65)'
          }}>
          <LogOut style={{ width: 14, height: 14 }} />
          <span className="hidden sm:inline">Logout</span>
        </button>

      </div>
    </header>
  )
}
