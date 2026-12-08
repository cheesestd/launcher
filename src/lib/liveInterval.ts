import { onRenderGate, renderLive } from './renderGate'


export function liveInterval(fn: () => void, ms: number): () => void {
  let id = 0
  const start = () => {
    if (!id) id = window.setInterval(fn, ms)
  }
  const stop = () => {
    if (!id) return
    window.clearInterval(id)
    id = 0
  }
  if (renderLive()) start()
  const off = onRenderGate(() => {
    if (!renderLive()) return stop()
    if (id) return
    fn()
    start()
  })
  return () => {
    stop()
    off()
  }
}
