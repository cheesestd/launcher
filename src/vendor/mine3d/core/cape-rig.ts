import { BoxGeometry, BufferAttribute, Group, Mesh, Vector2, Vector3, type Material } from 'three'
import type { CapeObject, PlayerObject } from 'skin3d'
import { capeSwing } from './skin-animations'

const SEGMENTS = 4
const SEGMENT_HEIGHT = 4
const CAPE_WIDTH = 10
const CAPE_DEPTH = 1
const CAPE_Z = CAPE_DEPTH / 2
const REST = [0, -0.03, -0.055, -0.08]
const MAX_ANGLE = 0.35

function setUVs(box: BoxGeometry, u: number, v: number, width: number, height: number, depth: number, textureWidth: number, textureHeight: number) {
  const toFaceVertices = (x1: number, y1: number, x2: number, y2: number) => [
    new Vector2(x1 / textureWidth, 1 - y2 / textureHeight),
    new Vector2(x2 / textureWidth, 1 - y2 / textureHeight),
    new Vector2(x2 / textureWidth, 1 - y1 / textureHeight),
    new Vector2(x1 / textureWidth, 1 - y1 / textureHeight),
  ]
  const top = toFaceVertices(u + depth, v, u + width + depth, v + depth)
  const bottom = toFaceVertices(u + width + depth, v, u + width * 2 + depth, v + depth)
  const left = toFaceVertices(u, v + depth, u + depth, v + depth + height)
  const front = toFaceVertices(u + depth, v + depth, u + width + depth, v + depth + height)
  const right = toFaceVertices(u + width + depth, v + depth, u + width + depth * 2, v + height + depth)
  const back = toFaceVertices(u + width + depth * 2, v + depth, u + width * 2 + depth * 2, v + height + depth)
  const uvRight = [right[3], right[2], right[0], right[1]]
  const uvLeft = [left[3], left[2], left[0], left[1]]
  const uvTop = [top[3], top[2], top[0], top[1]]
  const uvBottom = [bottom[0], bottom[1], bottom[3], bottom[2]]
  const uvFront = [front[3], front[2], front[0], front[1]]
  const uvBack = [back[3], back[2], back[0], back[1]]
  const data: number[] = []
  for (const face of [uvRight, uvLeft, uvTop, uvBottom, uvFront, uvBack]) {
    for (const uv of face) data.push(uv.x, uv.y)
  }
  const attr = box.attributes.uv as BufferAttribute
  attr.set(new Float32Array(data))
  attr.needsUpdate = true
}

function setCapeUVs(box: BoxGeometry, v: number) {
  setUVs(box, 0, v, CAPE_WIDTH, SEGMENT_HEIGHT, CAPE_DEPTH, 64, 32)
}

export class CapeRig {
  private readonly cape: CapeObject
  private readonly pivots: Group[] = []
  private readonly angles = new Float32Array(SEGMENTS)
  private readonly speeds = new Float32Array(SEGMENTS)
  private readonly root = new Group()
  private prevSwing = 0
  private prevLean = 0
  private started = false

  constructor(cape: CapeObject) {
    this.cape = cape
    const material = (cape as unknown as { material: Material }).material
    this.root.position.z = CAPE_Z
    let parent = this.root
    for (let i = 0; i < SEGMENTS; i++) {
      const pivot = new Group()
      if (i > 0) pivot.position.y = -SEGMENT_HEIGHT
      parent.add(pivot)
      const geometry = new BoxGeometry(CAPE_WIDTH, SEGMENT_HEIGHT, CAPE_DEPTH)
      setCapeUVs(geometry, i * SEGMENT_HEIGHT)
      const mesh = new Mesh(geometry, material)
      mesh.position.y = -SEGMENT_HEIGHT / 2
      pivot.add(mesh)
      this.angles[i] = REST[i] || 0
      pivot.rotation.x = this.angles[i]!
      this.pivots.push(pivot)
      parent = pivot
    }
    if (cape.cape.parent === cape) cape.remove(cape.cape)
    cape.add(this.root)
  }

  update(dt: number, time: number, player: PlayerObject): void {
    const body = player.skin.body
    const down = new Vector3(0, -1, 0).applyQuaternion(body.quaternion)
    const lean = Math.atan2(-down.z, -down.y)
    const swing = capeSwing(this.cape) - lean
    if (!this.cape.visible) {
      this.prevSwing = swing
      this.prevLean = lean
      return
    }
    if (dt <= 0) return
    const step = Math.min(0.05, dt)
    if (!this.started) {
      this.started = true
      this.prevSwing = swing
      this.prevLean = lean
      return
    }
    const motion = Math.max(-6, Math.min(6, (swing - this.prevSwing + (lean - this.prevLean) * 0.6) / step))
    this.prevSwing = swing
    this.prevLean = lean
    const drive = Math.max(-1, Math.min(1, motion * 8))
    const activity = Math.min(1, Math.abs(motion) * 8)
    const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    for (let i = 0; i < SEGMENTS; i++) {
      if (i === 0) {
        this.angles[0] = 0
        this.speeds[0] = 0
        this.pivots[0]!.rotation.x = 0
        continue
      }
      const rest = REST[i] || 0
      const wind = reduced ? 0 : Math.sin(time * 1.8 - i * 0.55) * (0.01 + i * 0.005) * activity
      const target = reduced ? rest : rest + drive * (0.06 + i * 0.04) + wind
      const stiffness = 22 - i * 2
      const damping = 5.5 + i * 0.7
      this.speeds[i] += (target - this.angles[i]) * stiffness * step
      this.speeds[i] *= Math.exp(-damping * step)
      this.angles[i] += this.speeds[i] * step
      if (Math.abs(target - rest) < 0.0005 && Math.abs(this.angles[i]! - rest) < 0.002 && Math.abs(this.speeds[i]!) < 0.002) {
        this.angles[i] = rest
        this.speeds[i] = 0
      }
      if (this.angles[i] > MAX_ANGLE) {
        this.angles[i] = MAX_ANGLE
        this.speeds[i] = 0
      } else if (this.angles[i] < -MAX_ANGLE) {
        this.angles[i] = -MAX_ANGLE
        this.speeds[i] = 0
      }
      this.pivots[i]!.rotation.x = this.angles[i]!
    }
  }
}
