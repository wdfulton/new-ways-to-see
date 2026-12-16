import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import { prepareCast } from './three/prepare.js'
import './styles.css'

prepareCast()
createRoot(document.getElementById('root')).render(<App />)

function loadRestingFonts() {
  import('@fontsource-variable/fraunces/full.css')
  import('@fontsource-variable/fraunces/full-italic.css')
  import('@fontsource/dm-mono/400.css')
}

if (window.__helioOpenDone || !document.documentElement.classList.contains('is-opening')) {
  loadRestingFonts()
} else {
  window.addEventListener('helio-open-done', loadRestingFonts, { once: true })
}
