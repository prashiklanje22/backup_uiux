import React, { createContext, useContext, useEffect, useState } from 'react'

const ThemeContext = createContext<any>({ theme: 'default', setTheme: () => {} })

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(
    () => localStorage.getItem('gfp-theme') || 'default'
  )

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    localStorage.setItem('gfp-theme', theme)
  }, [theme])

  // Apply immediately on mount (before paint)
  useEffect(() => {
    const saved = localStorage.getItem('gfp-theme') || 'default'
    document.documentElement.setAttribute('data-theme', saved)
  }, [])

  return (
    <ThemeContext.Provider value={{ theme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  )
}

export const useTheme = () => useContext(ThemeContext)
