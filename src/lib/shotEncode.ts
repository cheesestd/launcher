

type Reply = { id: number; blob?: Blob; error?: string }
const pending = new Map<number, (b: Blob | null) => void>()
let worker: Worker | null | undefined
let seq = 0

function encodeWorker(): Worker | null {
  if (worker !== undefined) return worker
  worker = null
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') return null
  try {
    const w = new Worker(new URL('./shotEncode.worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = (e: MessageEvent<Reply>) => {
      const done = pending.get(e.data.id)
      if (!done) return
      pending.delete(e.data.id)
      done(e.data.blob ?? null)
    }
    w.onerror = () => {
      
      worker = null
      w.terminate()
      for (const done of pending.values()) done(null)
      pending.clear()
    }
    worker = w
  } catch {
    worker = null
  }
  return worker
}

function encodeHere(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((ok) => {
    try {
      canvas.toBlob((b) => ok(b), 'image/webp', 0.9)
    } catch {
      ok(null)
    }
  })
}


export async function encodeBitmap(bitmap: ImageBitmap): Promise<Blob | null> {
  const w = encodeWorker()
  if (w) {
    const id = ++seq
    const blob = await new Promise<Blob | null>((ok) => {
      pending.set(id, ok)
      w.postMessage({ id, bitmap }, [bitmap])
    })
    if (blob) return blob
    
    return null
  }
  try {
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0)
    return await encodeHere(canvas)
  } finally {
    bitmap.close()
  }
}

export async function encodeStrip(canvas: HTMLCanvasElement): Promise<Blob | null> {
  const w = encodeWorker()
  if (w) {
    try {
      const bitmap = await createImageBitmap(canvas)
      const id = ++seq
      const blob = await new Promise<Blob | null>((ok) => {
        pending.set(id, ok)
        w.postMessage({ id, bitmap }, [bitmap])
      })
      if (blob) return blob
    } catch {
      
    }
  }
  return encodeHere(canvas)
}
