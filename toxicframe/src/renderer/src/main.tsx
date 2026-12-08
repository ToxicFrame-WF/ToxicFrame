// first: other modules call window.api while they load (e.g. clock.ts)
import './platform/tauri-api'
import './assets/main.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import PanelWindow from './components/overlay/PanelWindow'
import Tooltip from './components/Tooltip'

// the page also runs in one small window per panel (index.html#panel=recommend|rewards|riven|rivenNew)
const panel = /^#panel=(recommend|rewards|riven|rivenNew)$/.exec(location.hash)?.[1] as
  'recommend' | 'rewards' | 'riven' | 'rivenNew' | undefined
if (panel) document.documentElement.classList.add('tf-overlay')

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {panel ? <PanelWindow name={panel} /> : <App />}
    <Tooltip />
  </StrictMode>
)
