import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/ibm-plex-sans/400.css'
import '@fontsource/ibm-plex-sans/500.css'
import '@fontsource/ibm-plex-sans/600.css'
import '@fontsource/ibm-plex-mono/400.css'
import '@fontsource/ibm-plex-mono/500.css'
import App from './App'
import { Titlebar } from './components/Titlebar'
import './styles/tokens.css'
import './styles/base.css'
import './styles/effects.css'
import './styles/shell.css'
import './styles/library.css'
import './styles/course.css'
import './styles/settings.css'
import './styles/materials.css'
import './styles/organize.css'
import './styles/player.css'
import './styles/auth.css'
import './styles/import.css'
import './styles/feedback.css'
import './styles/loader.css'
import './styles/titlebar.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Titlebar />
    <App />
  </StrictMode>
)
