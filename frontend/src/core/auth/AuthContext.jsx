import React, { createContext, useContext, useState, useEffect } from 'react'
import client from '../api/client'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    const stored = localStorage.getItem('user')
    const token = localStorage.getItem('access_token')
    if (stored && token) {
      setUser(JSON.parse(stored))
    }
    setIsLoading(false)
  }, [])

  const login = async (loginId, password) => {
    const res = await client.post('/auth/login', { login_id: loginId, password })
    const { access_token, user: userData } = res.data
    localStorage.setItem('access_token', access_token)
    localStorage.setItem('user', JSON.stringify(userData))
    // tenant/entity/branch context lives inside the user object
    if (userData.tenant_id  != null) localStorage.setItem('tenant_id',  String(userData.tenant_id))
    if (userData.entity_id  != null) localStorage.setItem('entity_id',  String(userData.entity_id))
    if (userData.branch_id  != null) localStorage.setItem('branch_id',  String(userData.branch_id))
    if (userData.user_scope != null) localStorage.setItem('user_scope', userData.user_scope)
    setUser(userData)
    return userData
  }

  const logout = () => {
    localStorage.removeItem('access_token')
    localStorage.removeItem('user')
    localStorage.removeItem('tenant_id')
    localStorage.removeItem('entity_id')
    localStorage.removeItem('branch_id')
    localStorage.removeItem('user_scope')
    setUser(null)
  }

  const hasRole = (role) => {
    if (!user) return false
    if (user.is_superuser) return true
    return user.roles?.includes(role)
  }

  // Expose tenant/entity/branch context read from localStorage (set on login)
  const tenantId  = localStorage.getItem('tenant_id')  ? parseInt(localStorage.getItem('tenant_id'))  : null
  const entityId  = localStorage.getItem('entity_id')  ? parseInt(localStorage.getItem('entity_id'))  : null
  const branchId  = localStorage.getItem('branch_id')  ? parseInt(localStorage.getItem('branch_id'))  : null
  const userScope = localStorage.getItem('user_scope') ?? null

  return (
    <AuthContext.Provider value={{ user, isLoading, login, logout, hasRole, tenantId, entityId, branchId, userScope }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
