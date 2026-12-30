'use client'

import { createContext, useContext, useEffect, useMemo, useState } from 'react'

// The four presets, `<brand>-<mode>`.
export type ThemeMode = 'light' | 'dark'
export type ThemeBrand = 'branded' | 'plain'
export type ThemeName = `${ThemeBrand}-${ThemeMode}`
export const THEME_NAMES: readonly ThemeName[] = [
  'branded-light',
  'plain-light',
  'branded-dark',
  'plain-dark',
]

const DemoThemeContext = createContext<{
  theme: ThemeName
  setTheme: (theme: ThemeName) => void
} | null>(null)

/**
 * Holds the kit theme above the pages, so the home page and the dashboard
 * share it across client navigation. A reload starts from branded light.
 */
export function DemoThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<ThemeName>('branded-light')
  // The kit reads its theme from these two attributes on <html>.
  useEffect(() => {
    const [brand, mode] = theme.split('-')
    document.documentElement.dataset.zdBrand = brand
    document.documentElement.dataset.zdMode = mode
  }, [theme])
  const value = useMemo(() => ({ theme, setTheme }), [theme])
  return <DemoThemeContext value={value}>{children}</DemoThemeContext>
}

export function useDemoTheme() {
  const context = useContext(DemoThemeContext)
  if (!context) throw new Error('useDemoTheme needs DemoThemeProvider')
  return context
}
