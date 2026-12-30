
import './lib/stubMode'
import { createRoot } from 'react-dom/client'
import './i18n'
import './styles/01-base.css'
import './styles/02-kit.css'
import './styles/03-mods.css'
import './styles/04-hosting.css'
import './styles/05-media.css'
import './styles/06-onboarding.css'
import './styles/07-density.css'
import './styles/09-wide.css'
import './styles/10-call.css'
import './styles/11-rooms.css'
import './styles/12-pixel.css'



import './styles/pixel/builds.css'
import './styles/pixel/first-run.css'
import './styles/pixel/hosting-settings.css'
import './styles/pixel/rail.css'
import './styles/pixel/settings.css'
import './styles/pixel/feedback.css'
import './styles/pixel/gfx-presets.css'
import './styles/pixel/shell.css'
import './styles/pixel/build-page.css'
import './styles/pixel/build-extras.css'
import { App } from './App'
import './styles/classic.css'
import './styles/pixel/layers.css'

import './styles/13-lite.css'
import './styles/pixel/backdrop.css'
import './styles/pixel/shell-c6.css'

import './styles/epoch-theme.css'
import './styles/themes/emerald.css'
import './styles/themes/amethyst.css'
import './styles/themes/inferno.css'
import './styles/themes/pink.css'
import { openExt } from './lib/api'
import { initRenderGate } from './lib/renderGate'
import { initLiteMode } from './lib/liteMode'
import { initJankWatch } from './lib/jank'
import { webviewFailure } from './lib/webviewHealth'
import { installAspectRatioFallback } from './lib/aspectRatioFallback'
import { installBrokenImageGuard } from './lib/brokenImages'

if (!import.meta.env.DEV) {
  document.addEventListener('contextmenu', (e) => {
    const t = e.target as HTMLElement | null
    if (t && t.closest('input, textarea, [contenteditable="true"]')) return
    e.preventDefault()
  })
}



document.addEventListener('click', (e) => {
  if (e.defaultPrevented) return
  const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
  if (!a || !/^https?:/i.test(a.getAttribute('href') || '')) return
  e.preventDefault()
  openExt(a.href)
})


void import('./lib/festive').then((m) => m.initFestive())

initLiteMode()

try {
  const savedTheme = localStorage.getItem('m-theme')
  if (savedTheme === 'emerald' || savedTheme === 'amethyst' || savedTheme === 'inferno' || savedTheme === 'pink')
    document.documentElement.setAttribute('data-theme', savedTheme)
} catch {}

initRenderGate()
initJankWatch()

void webviewFailure()

installAspectRatioFallback()
installBrokenImageGuard()

const root = createRoot(document.getElementById('root')!)
root.render(<App />)
void import('./lib/backdrop').then((m) => m.initBackdrop())
