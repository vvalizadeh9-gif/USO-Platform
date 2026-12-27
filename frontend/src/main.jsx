import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import ErrorBoundary from './components/ErrorBoundary'
import { AuthProvider } from './context/AuthContext'
import { ToastProvider } from './context/ToastContext'
import { reloadOnce } from './lib/lazyPage'
import { applyMotionPreference } from './lib/motionPreference'
import SmoothRouter from './shell/SmoothRouter'
import './styles/app.css'
import './styles/kpi-strip.css'
import './styles/dt-dashboard.css'
import './styles/acceptance-dashboard.css'
import './styles/uep-tokens.css'
import './styles/band.css'
import './styles/signin.css'
import './styles/page-turn.css'

// Before the first render, so no animation starts that should not.
applyMotionPreference()

// A page file (or its stylesheet) gone after a deploy: see lib/lazyPage.js.
window.addEventListener('vite:preloadError', reloadOnce)

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary level="app">
      <SmoothRouter>
        <AuthProvider>
          <ToastProvider>
            <App />
          </ToastProvider>
        </AuthProvider>
      </SmoothRouter>
    </ErrorBoundary>
  </StrictMode>
)
