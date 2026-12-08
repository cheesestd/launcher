
export interface GlHolder {
  
  release(): void
}

let tail: Promise<unknown> = Promise.resolve()
let owner: GlHolder | null = null
let running = 0

export function withSnapshotGl<T>(holder: GlHolder, job: () => Promise<T>): Promise<T> {
  const run = tail.then(() => {
    if (owner && owner !== holder) owner.release()
    owner = holder
    running++
    return job().finally(() => running--)
  })
  tail = run.catch(() => undefined)
  return run
}


export function releaseSnapshotGl(): void {
  if (!owner) return
  if (running) {
    const h = owner
    tail = tail.then(() => {
      if (owner === h && !running) {
        h.release()
        owner = null
      }
    })
    return
  }
  owner.release()
  owner = null
}


export const snapshotGlOwner = () => owner
