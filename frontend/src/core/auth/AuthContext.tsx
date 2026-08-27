import React, { createContext, useContext, useState, useEffect } from 'react'
import client from '../api/client'

const AuthContext = createContext<any>(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState<any>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [toolCodes, setToolCodes] = useState<any>(() => {
    try { return JSON.parse(localStorage.getItem('tool_codes') || '[]') } catch { return [] }
  })

  useEffect(() => {
    const stored = localStorage.getItem('user')
    const token = localStorage.getItem('access_token')
    if (stored && token) {
      const userData = JSON.parse(stored)
      setUser(userData)
      if (!userData.is_superuser && userData.user_type === 'DEVELOPER') {
        _fetchToolCodes(userData.id)
      }
    }
    setIsLoading(false)
  }, [])

  const _fetchToolCodes = async (userId) => {
    try {
      const res = await client.get(`/platform/users/${userId}/tools`)
      const codes = res.data || []
      localStorage.setItem('tool_codes', JSON.stringify(codes))
      setToolCodes(codes)
    } catch {
      // non-critical — developer sees no tools if fetch fails
    }
  }

  // Persist a completed session (from local login, MFA verify, or OIDC callback).
  const applySession = async (data) => {
    const { access_token, refresh_token, user: userData } = data
    localStorage.setItem('access_token', access_token)
    if (refresh_token) localStorage.setItem('refresh_token', refresh_token)
    localStorage.setItem('user', JSON.stringify(userData))
    if (userData.tenant_id      != null) localStorage.setItem('tenant_id',      String(userData.tenant_id))
    if (userData.entity_id      != null) localStorage.setItem('entity_id',      String(userData.entity_id))
    if (userData.branch_id      != null) localStorage.setItem('branch_id',      String(userData.branch_id))
    if (userData.user_scope     != null) localStorage.setItem('user_scope',     userData.user_scope)
    if (userData.user_type      != null) localStorage.setItem('user_type',      userData.user_type)
    if (userData.is_portal_user != null) localStorage.setItem('is_portal_user', String(userData.is_portal_user))
    setUser(userData)
    if (!userData.is_superuser && userData.user_type === 'DEVELOPER') {
      await _fetchToolCodes(userData.id)
    } else {
      localStorage.removeItem('tool_codes')
      setToolCodes([])
    }
    return userData
  }

  // Returns either a completed user object, or an MFA challenge the caller must
  // resolve: { mfaRequired: true, mfaSetupRequired, mfaToken }.
  const login = async (loginId, password) => {
    const res = await client.post('/auth/login', { login_id: loginId, password })
    if (res.data?.mfa_required) {
      return {
        mfaRequired:      true,
        mfaSetupRequired: !!res.data.mfa_setup_required,
        mfaToken:         res.data.mfa_token,
      }
    }
    return await applySession(res.data)
  }

  const logout = () => {
    localStorage.removeItem('access_token')
    localStorage.removeItem('user')
    localStorage.removeItem('tenant_id')
    localStorage.removeItem('entity_id')
    localStorage.removeItem('branch_id')
    localStorage.removeItem('user_scope')
    localStorage.removeItem('user_type')
    localStorage.removeItem('is_portal_user')
    localStorage.removeItem('tool_codes')
    setToolCodes([])
    setUser(null)
  }

  const hasRole = (role) => {
    if (!user) return false
    if (user.is_superuser) return true
    return user.roles?.includes(role)
  }

  const tenantId      = localStorage.getItem('tenant_id')      ? parseInt(localStorage.getItem('tenant_id') as string)  : null
  const entityId      = localStorage.getItem('entity_id')      ? parseInt(localStorage.getItem('entity_id') as string)  : null
  const branchId      = localStorage.getItem('branch_id')      ? parseInt(localStorage.getItem('branch_id') as string)  : null
  const userScope     = localStorage.getItem('user_scope')     ?? null
  // Derive from user object first (most reliable), fall back to dedicated key
  // Never default to DEVELOPER — entity/portal users must be explicit
  const userType      = user?.user_type ?? localStorage.getItem('user_type') ?? null
  const isPortalUser  = localStorage.getItem('is_portal_user') === 'true' || userType === 'PORTAL_USER'
  const isEntityAdmin = userType === 'ENTITY_ADMIN'

  return (
    <AuthContext.Provider value={{
      user, isLoading, login, logout, hasRole, applySession,
      tenantId, entityId, branchId, userScope,
      userType, isPortalUser, isEntityAdmin, toolCodes,
    }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth: any = () => useContext(AuthContext)
