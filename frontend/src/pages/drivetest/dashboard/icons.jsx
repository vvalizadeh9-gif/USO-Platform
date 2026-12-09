// The few line icons the dashboard draws, at the mockup's weights.
const base = { fill: 'none', stroke: 'currentColor', strokeLinecap: 'round', 'aria-hidden': true }

export const ChevronIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" strokeWidth="2.4" {...base}><path d="M9 6l6 6-6 6" /></svg>
)
export const DownloadIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" strokeWidth="2" {...base}><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></svg>
)
export const SunIcon = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" strokeWidth="2.2" {...base}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
  </svg>
)
export const MoonIcon = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" strokeWidth="2.2" {...base}><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" /></svg>
)
