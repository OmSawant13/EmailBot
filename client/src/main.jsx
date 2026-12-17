import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

import { lazy, Suspense } from 'react'

// Dev-only design preview with sample data (#preview/…); tree-shaken from production builds.
const Preview = import.meta.env.DEV ? lazy(() => import('./dev/Preview.jsx')) : null
const showPreview = Preview && window.location.hash.startsWith('#preview')

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {showPreview ? <Suspense fallback={null}><Preview /></Suspense> : <App />}
  </StrictMode>,
)
