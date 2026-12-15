import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import './store/theme'
import './styles/app.css'

// Linux: el clic de la rueda pega la "selección primaria" (lo último que se seleccionó).
// En Huella la rueda mueve la hoja: ese pegado se anula (Ctrl+V sigue pegando).
let middleAt = -Infinity
window.addEventListener('pointerdown', (e) => e.button === 1 && (middleAt = e.timeStamp), true)
window.addEventListener('keydown', () => (middleAt = -Infinity), true)
window.addEventListener('auxclick', (e) => e.button === 1 && e.preventDefault(), true)
window.addEventListener(
  'paste',
  (e) => {
    if (e.timeStamp - middleAt < 1500) {
      e.preventDefault()
      e.stopImmediatePropagation()
    }
  },
  true
)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
