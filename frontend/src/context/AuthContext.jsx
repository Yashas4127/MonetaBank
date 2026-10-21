import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react"
import api from "../api/client"

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  const refreshUser = useCallback(async () => {
    const { data } = await api.get("/auth/me")
    setUser(data.user)
    return data.user
  }, [])

  useEffect(() => {
    refreshUser().catch(() => setUser(null)).finally(() => setLoading(false))
  }, [refreshUser])

  useEffect(() => {
    const expireSession = () => setUser(null)
    window.addEventListener("bank-session-expired", expireSession)
    return () => window.removeEventListener("bank-session-expired", expireSession)
  }, [])

  const login = useCallback(async credentials => {
    await api.post("/auth/login", credentials)
    return refreshUser()
  }, [refreshUser])

  const register = useCallback(async details => {
    await api.post("/auth/register", details)
    return refreshUser()
  }, [refreshUser])

  const logout = useCallback(async () => {
    try {
      await api.post("/auth/logout")
    } finally {
      setUser(null)
    }
  }, [])

  const value = useMemo(() => ({ user, loading, login, register, logout, refreshUser }), [
    user, loading, login, register, logout, refreshUser
  ])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export const useAuth = () => useContext(AuthContext)
