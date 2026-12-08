// Первым: до модулей, которые читают адрес API при импорте.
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
// Экранные дополнения пиксельного языка: по файлу на зону (docs/PIXEL-LANGUAGE.md).
// Импорты явные, а не glob: glob-импорты Vite поднимает НАД остальными,
// и кит перебивал эти правила (22.09.2026).
import './styles/pixel/builds.css'
import './styles/pixel/first-run.css'
import './styles/pixel/hosting-settings.css'
import './styles/pixel/rail.css'
import './styles/pixel/settings.css'
// Кнопка «жучок» стоит в верхней полосе с первого кадра, а её цвет — в этом
// файле. Раньше CSS приходил вместе с ленивым окном отзыва: до клика кнопка
// была серой и только после нажатия «входила в цветовую гамму».
import './styles/pixel/feedback.css'
import './styles/pixel/gfx-presets.css'
import './styles/pixel/shell.css'
import { App } from './App'
import './styles/classic.css'
// Последним: лёгкий режим и «меньше движения» бьют остальные правила (lib/liteMode.ts).
import './styles/13-lite.css'
// Фирменная палитра Epoch поверх кита.
import './styles/epoch-theme.css'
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

// Любая внешняя ссылка, которую не перехватил сам компонент, открывается в
// браузере: иначе окно лаунчера уходит на чужой сайт (аудит 24.09.2026).
document.addEventListener('click', (e) => {
  if (e.defaultPrevented) return
  const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
  if (!a || !/^https?:/i.test(a.getAttribute('href') || '')) return
  e.preventDefault()
  openExt(a.href)
})

// Новогодняя тема: у всех с 01.12 по 20.01, в тестовой сборке 99.x — всегда.
void import('./lib/festive').then((m) => m.initFestive())
// Лёгкий режим по железу — класс на <html> до первого кадра.
initLiteMode()
// Окно лаунчера замирает, пока не видно или поверх идёт игра.
initRenderGate()
initJankWatch()
// Прошлое окно убил сбой видеокарты — WebGL выключаем до первого кадра лобби.
void webviewFailure()

installAspectRatioFallback()
installBrokenImageGuard()

const root = createRoot(document.getElementById('root')!)
root.render(<App />)
