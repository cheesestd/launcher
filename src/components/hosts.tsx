import { useUi } from '../state/ui'
import { useConfirm } from '../state/confirm'
import { useWallpaperLibrary } from './wallpaperLibStore'
import { useLightbox } from './lightboxStore'
import { lateMount, lazyHost, lazyHostWith } from '../lib/lateMount'

/*
 * Окна и подвалы, которые открываются не в каждом сеансе. Их код — отдельные
 * чанки: грузится, когда окно впервые понадобилось (флаг в хранилище стал true),
 * а не в стартовом бандле.
 */

const modalOpen = (id: 'accModal') => () => useUi((s) => s.modals[id].open || s.modals[id].vis)

export const AccountAddModal = lazyHost(() => import('../modals/AccountAdd').then((m) => ({ default: m.AccountAddModal })), modalOpen('accModal'))
export const ConfirmModal = lazyHost(() => import('./ConfirmModal').then((m) => ({ default: m.ConfirmModal })), () => useConfirm((s) => s.open))
export const WallpaperLibrary = lazyHost(() => import('./WallpaperLibrary').then((m) => ({ default: m.WallpaperLibrary })), () => useWallpaperLibrary((s) => s.open))
export const ImageLightbox = lazyHost(() => import('./ImageLightbox').then((m) => ({ default: m.ImageLightbox })), () => useLightbox((s) => !!s.src))

/** Вход: нужен только тому, кто не вошёл (первый запуск, выход из аккаунта). */
export const Login = lazyHostWith<{ on: boolean }>(
  () => import('../screens/Login').then((m) => ({ default: m.Login })),
  (p) => p.on,
)

/** Подсказки поверх интерфейса: нужны не с первым кадром, а когда человек начал водить мышью. */
export const PixelTip = lateMount(() => import('./PixelTip').then((m) => ({ default: m.PixelTip })), 800)

// 3D-персонаж лобби переживает уход с главной (components/lobby/LobbyKeeper); чанк — с первым заходом в лобби.
export const LobbyKeeper = lazyHost(
  () => import('./lobby/LobbyKeeper').then((m) => ({ default: m.LobbyKeeper })),
  () => useUi((s) => s.screen === 'play'),
)
