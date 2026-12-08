


export function installBrokenImageGuard(): void {
  if (typeof document === 'undefined') return
  document.addEventListener(
    'error',
    (e) => {
      const el = e.target
      if (el instanceof HTMLImageElement) el.classList.add('img-broken')
    },
    true,
  )
  document.addEventListener(
    'load',
    (e) => {
      const el = e.target
      if (el instanceof HTMLImageElement && el.classList.contains('img-broken')) el.classList.remove('img-broken')
    },
    true,
  )
  window.addEventListener('online', () => {
    document.querySelectorAll<HTMLImageElement>('img.img-broken').forEach((img) => {
      const src = img.src
      img.removeAttribute('src')
      img.src = src
    })
  })
}
