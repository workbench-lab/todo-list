import '@fontsource-variable/onest'
import { preloadFeatures } from 'motion/react'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import './index.css'

// Fetch the layout and drag features up front so the first animations and drags are not missed.
void preloadFeatures()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
