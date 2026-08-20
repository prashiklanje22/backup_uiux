import React, { useState, useRef, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { LogOut, Menu, Bell, BellDot, Check, CheckCheck, X } from 'lucide-react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../auth/AuthContext'
<<<<<<< HEAD
=======
import HeaderMfaButton from '../auth/HeaderMfaButton'
import LocaleSwitcher from '../i18n/LocaleSwitcher'
import CmdKBar from '../search/CmdKBar'
import { useI18n } from '../i18n'
>>>>>>> origin/main
import notificationsApi from '../api/notificationsApi'

export default function Header({
  onMenuToggle,
  globalSearch,
  setGlobalSearch,
  setSearchOpen
}) {
  const { user, logout } = useAuth()
  const { t } = useI18n()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const dropRef = useRef<any>(null)

  const handleLogout = () => { logout(); navigate('/login') }

  const initials = user?.full_name
    ?.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase() ?? '?'

  // Poll unread count every 30s
  const { data: countData } = useQuery({
    queryKey: ['notif-count'],
    queryFn: notificationsApi.unreadCount,
    refetchInterval: 30_000,
    staleTime: 15_000,
  })
  const unread = countData?.unread ?? 0

  // Load inbox when dropdown opens
  const { data: inbox = [] } = useQuery({
    queryKey: ['notif-inbox'],
    queryFn: () => notificationsApi.inbox(1, 15),
    enabled: open,
    staleTime: 10_000,
  })

  const markRead = useMutation({
    mutationFn: (id: any) => notificationsApi.markRead(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['notif-count'] })
      qc.invalidateQueries({ queryKey: ['notif-inbox'] })
    },
  })

  const markAll = useMutation({
    mutationFn: notificationsApi.markAllRead,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['notif-count'] })
      qc.invalidateQueries({ queryKey: ['notif-inbox'] })
    },
  })

  // Close on outside click
  useEffect(() => {
    if (!open) return
    const handler = (e) => {
      if (dropRef.current && !dropRef.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  return (
    <header className="h-14 flex items-center justify-between px-4 sm:px-5 flex-shrink-0 z-10 relative overflow-visible"
      style={{
        background: 'var(--form-header-bg)',
        boxShadow: 'var(--form-header-shadow)',
      }}>

      {/* Subtle inner highlight orb */}
      <div className="absolute pointer-events-none"
        style={{
          top: -30, right: '30%', width: 180, height: 180, borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(255,255,255,0.06), transparent 70%)'
        }} />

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

      {/* Left side */}
      <div className="hidden md:flex items-center gap-4 flex-1">

        <span className="text-[10px] font-bold tracking-[0.2em] text-white/40 uppercase">
          GFP Platform
        </span>

      </div>

      {/* ── Right: actions ── */}
      <div className="flex items-center gap-1.5">

<<<<<<< HEAD
        {/* Global Search */}
        <input
          type="text"
          placeholder="Search forms..."
          value={globalSearch}
          onChange={(e) => setGlobalSearch(e.target.value)}
          onFocus={() => setSearchOpen(true)}
          className="w-72 px-3 py-2 rounded-lg border text-sm outline-none mr-3"
          style={{
            background: "rgba(255,255,255,0.12)",
            border: "1px solid rgba(255,255,255,0.18)",
            color: "#fff",
          }}
        />
        
=======
        {/* Global search (⌘K / Ctrl+K) */}
        <CmdKBar />

        {/* Language switcher */}
        <LocaleSwitcher />

        {/* Two-factor setup */}
        <HeaderMfaButton />

>>>>>>> origin/main
        {/* Bell + dropdown */}
        <div className="relative" ref={dropRef}>
          <button
            onClick={() => setOpen(p => !p)}
            className="relative p-2 rounded-xl transition-all"
            style={{
              color: open ? '#fff' : 'rgba(255,255,255,0.65)',
              background: open ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.07)',
            }}
            onMouseEnter={e => { if (!open) { e.currentTarget.style.background = 'rgba(255,255,255,0.14)'; e.currentTarget.style.color = '#fff' } }}
            onMouseLeave={e => { if (!open) { e.currentTarget.style.background = 'rgba(255,255,255,0.07)'; e.currentTarget.style.color = 'rgba(255,255,255,0.65)' } }}
            aria-label="Notifications">
            {unread > 0
              ? <BellDot style={{ width: 17, height: 17 }} />
              : <Bell style={{ width: 17, height: 17 }} />}
            {unread > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full text-[10px] font-bold leading-4 text-white text-center"
                style={{ background: '#ef4444' }}>
                {unread > 99 ? '99+' : unread}
              </span>
            )}
          </button>

          {/* Dropdown panel */}
          {open && (
            <div className="absolute right-0 top-full mt-2 w-80 bg-white rounded-2xl shadow-2xl border border-gray-100 z-50 overflow-hidden"
              style={{ boxShadow: '0 20px 60px rgba(0,0,0,0.15)' }}>

              {/* Panel header */}
              <div className="flex items-center justify-between px-4 py-3 border-b">
                <div className="flex items-center gap-2">
                  <Bell className="h-4 w-4 text-indigo-500" />
                  <span className="font-semibold text-sm text-gray-800">Notifications</span>
                  {unread > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-600">
                      {unread} new
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  {unread > 0 && (
                    <button
                      onClick={() => markAll.mutate()}
                      title="Mark all read"
                      className="p-1 rounded-lg text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors">
                      <CheckCheck className="h-4 w-4" />
                    </button>
                  )}
                  <button onClick={() => setOpen(false)}
                    className="p-1 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors">
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Notification list */}
              <div className="max-h-96 overflow-y-auto divide-y divide-gray-50">
                {inbox.length === 0 ? (
                  <div className="text-center py-10 text-gray-400">
                    <Bell className="h-8 w-8 mx-auto mb-2 opacity-30" />
                    <p className="text-sm">No notifications</p>
                  </div>
                ) : inbox.map(n => (
                  <div key={n.id}
                    className={`flex gap-3 px-4 py-3 transition-colors ${n.status === 'PENDING' ? 'bg-indigo-50/40' : ''}`}>
                    <div className="flex-shrink-0 mt-0.5">
                      <div className={`w-2 h-2 rounded-full mt-1.5 ${n.status === 'PENDING' ? 'bg-indigo-500' : 'bg-gray-200'}`} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className={`text-[13px] font-medium leading-snug ${n.status === 'PENDING' ? 'text-gray-900' : 'text-gray-500'}`}>
                        {n.title}
                      </p>
                      <p className="text-[12px] text-gray-400 mt-0.5 leading-snug line-clamp-2">{n.body}</p>
                      <p className="text-[10px] text-gray-300 mt-1">
                        {n.created_at ? new Date(n.created_at).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' }) : ''}
                      </p>
                    </div>
                    {n.status === 'PENDING' && (
                      <button
                        onClick={() => markRead.mutate(n.id)}
                        title="Mark read"
                        className="flex-shrink-0 p-1 rounded-lg text-gray-300 hover:text-indigo-500 hover:bg-indigo-50 transition-colors">
                        <Check className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {/* Footer */}
              {inbox.length > 0 && (
                <div className="border-t px-4 py-2.5 text-center">
                  <button
                    onClick={() => { setOpen(false) }}
                    className="text-[12px] font-medium text-indigo-600 hover:text-indigo-700 transition-colors">
                    View all
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Divider */}
        <div className="w-px h-5 mx-1" style={{ background: 'rgba(255,255,255,0.15)' }} />

        {/* User pill */}
        <div className="flex items-center gap-2.5 pl-1.5 pr-3 py-1.5 rounded-xl cursor-default transition-all"
          style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.12)' }}
          onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.14)'}
          onMouseLeave={e => e.currentTarget.style.background = 'rgba(255,255,255,0.08)'}>

          <div className="w-7 h-7 rounded-full flex items-center justify-center text-white text-[11px] font-bold flex-shrink-0"
            style={{
              background: 'linear-gradient(135deg, rgba(255,255,255,0.3), rgba(255,255,255,0.15))',
              border: '1.5px solid rgba(255,255,255,0.35)',
              letterSpacing: '0.04em',
            }}>
            {initials}
          </div>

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
          <span className="hidden sm:inline">{t('header_logout')}</span>
        </button>

      </div>
    </header>
  )
}
