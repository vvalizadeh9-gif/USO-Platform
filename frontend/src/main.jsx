import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import ErrorBoundary from './components/ErrorBoundary'
import { AuthProvider } from './context/AuthContext'
import { ToastProvider } from './context/ToastContext'
import { reloadOnce } from './lib/lazyPage'
import { applyMotionPreference } from './lib/motionPreference'
import './styles/app.css'
import './styles/kpi-strip.css'
import './styles/dt-dashboard.css'
import './styles/acceptance-dashboard.css'
import './styles/uep-tokens.css'
import './styles/band.css'
import './styles/signin.css'
// Last, so the phone layout wins over the desktop rules it replaces.
import './styles/phone.css'

// Before the first render, so no animation starts that should not.
applyMotionPreference()

// A page file (or its stylesheet) gone after a deploy: see lib/lazyPage.js.
window.addEventListener('vite:preloadError', reloadOnce)

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary level="app">
      <BrowserRouter>
        <AuthProvider>
          <ToastProvider>
            <App />
          </ToastProvider>
        </AuthProvider>
      </BrowserRouter>
    </ErrorBoundary>
  </StrictMode>
)
