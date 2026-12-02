/**
 * Design tokens — single source of truth
 * Inspired by reference screenshots: royal indigo #3D52A1, light #F6F6F6
 */

export const tokens = {
  color: {
    primary: '#3D52A1',
    primaryHover: '#2f418a',
    primaryActive: '#24336e',
    primaryLight: '#eef0f9',
    bg: '#F6F6F6',
    surface: '#ffffff',
    surfaceAlt: '#F6F6F6',
    sidebar: '#3D52A1',
    sidebarHover: '#34478d',
    text: '#1a1a2e',
    textSecondary: '#5a5a72',
    textMuted: '#8a8aa3',
    border: '#e8e8f0',
    borderLight: '#f0f0f5',
    success: '#237804',
    warning: '#ad6800',
    error: '#a8071a',
    info: '#0958d9',
    quarantine: '#fa541c',
    tempClear: '#faad14',
    finalClear: '#52c41a',
  },
  radius: {
    xs: 6,
    sm: 8,
    md: 14,
    lg: 18,
    xl: 24,
    pill: 999,
  },
  shadow: {
    card: '0 2px 12px rgba(61,82,161,0.08)',
    cardHover: '0 6px 20px rgba(61,82,161,0.14)',
    sidebar: '4px 0 24px rgba(0,0,0,0.12)',
  },
  spacing: {
    xs: 4,
    sm: 8,
    md: 16,
    lg: 24,
    xl: 32,
  },
  font: {
    ar: "'IBM Plex Sans Arabic', 'Noto Naskh Arabic', 'Segoe UI', system-ui, sans-serif",
    en: "'Inter', 'Segoe UI', system-ui, sans-serif",
    mono: "'JetBrains Mono', ui-monospace, monospace",
  },
  layout: {
    sidebarWidth: 280,
    sidebarCollapsed: 72,
    headerHeight: 64,
    contentMax: 1280,
  },
} as const;
