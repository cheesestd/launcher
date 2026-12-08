import { readCosmeticMesh, type MeshBone } from './cosmeticGeometry'
import { poseOf, type AnimationClip } from './cosmeticAnimation'


type Matrix = number[]


export const EMOTE_PARTS: Record<string, string> = {
  head: 'head',
  body: 'body',
  arm_left: 'leftArm',
  arm_right: 'rightArm',
  leg_left: 'leftLeg',
  leg_right: 'rightLeg',
}

const ALIASES: Record<string, string> = {
  left_arm: 'arm_left',
  right_arm: 'arm_right',
  left_leg: 'leg_left',
  right_leg: 'leg_right',
}


export interface PartPose {
  shift: [number, number, number]
  turn: [number, number, number]
  
  matrix: number[]
  
  pivot: [number, number, number]
  
  gone: boolean
}

const GONE_SCALE = 0.02

const radians = (degrees: number) => (degrees * Math.PI) / 180

function rotation(rx: number, ry: number, rz: number): Matrix {
  const cx = Math.cos(rx)
  const sx = Math.sin(rx)
  const cy = Math.cos(ry)
  const sy = Math.sin(ry)
  const cz = Math.cos(rz)
  const sz = Math.sin(rz)
  return [
    cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx, 0,
    sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx, 0,
    -sy, cy * sx, cy * cx, 0,
  ]
}

function multiply(parent: Matrix, child: Matrix): Matrix {
  const out = new Array<number>(12).fill(0)
  for (let row = 0; row < 3; row++) {
    const p = row * 4
    for (let column = 0; column < 3; column++) {
      out[p + column] =
        parent[p]! * child[column]! + parent[p + 1]! * child[4 + column]! + parent[p + 2]! * child[8 + column]!
    }
    out[p + 3] = parent[p]! * child[3]! + parent[p + 1]! * child[7]! + parent[p + 2]! * child[11]! + parent[p + 3]!
  }
  return out
}


function rowsOf(matrix: Matrix): number[] {
  const m = [
    matrix[0]!, matrix[1]!, matrix[2]!,
    matrix[4]!, matrix[5]!, matrix[6]!,
    matrix[8]!, matrix[9]!, matrix[10]!,
  ]
  for (let column = 0; column < 3; column++) {
    for (let earlier = 0; earlier < column; earlier++) {
      const dot = m[column]! * m[earlier]! + m[3 + column]! * m[3 + earlier]! + m[6 + column]! * m[6 + earlier]!
      m[column] = m[column]! - dot * m[earlier]!
      m[3 + column] = m[3 + column]! - dot * m[3 + earlier]!
      m[6 + column] = m[6 + column]! - dot * m[6 + earlier]!
    }
    const length = Math.sqrt(m[column]! ** 2 + m[3 + column]! ** 2 + m[6 + column]! ** 2)
    if (length <= 0.00001) {
      m[column] = column === 0 ? 1 : 0
      m[3 + column] = column === 1 ? 1 : 0
      m[6 + column] = column === 2 ? 1 : 0
    } else {
      m[column] = m[column]! / length
      m[3 + column] = m[3 + column]! / length
      m[6 + column] = m[6 + column]! / length
    }
  }
  return m
}



const GAME_PIVOTS: Record<string, [number, number, number]> = {
  head: [0, 0, 0],
  body: [0, 0, 0],
  arm_left: [5, 2, 0],
  arm_right: [-5, 2, 0],
  leg_left: [1.9, 12, 0],
  leg_right: [-1.9, 12, 0],
}


function shiftOf(now: Matrix, was: Matrix, pivot: [number, number, number]): [number, number, number] {
  const dx = pivot[0] - was[3]!
  const dy = pivot[1] - was[7]!
  const dz = pivot[2] - was[11]!
  const back = rowsOf(was)
  const lx = back[0]! * dx + back[3]! * dy + back[6]! * dz
  const ly = back[1]! * dx + back[4]! * dy + back[7]! * dz
  const lz = back[2]! * dx + back[5]! * dy + back[8]! * dz
  return [
    now[3]! + now[0]! * lx + now[1]! * ly + now[2]! * lz - pivot[0],
    now[7]! + now[4]! * lx + now[5]! * ly + now[6]! * lz - pivot[1],
    now[11]! + now[8]! * lx + now[9]! * ly + now[10]! * lz - pivot[2],
  ]
}

const isGone = (m: Matrix) =>
  [0, 1, 2].every((column) => Math.hypot(m[column]!, m[4 + column]!, m[8 + column]!) < GONE_SCALE)

function turnOf(r: number[]): [number, number, number] {
  const clamp = (value: number) => Math.max(-1, Math.min(1, value))
  return [Math.atan2(r[7]!, r[8]!), Math.asin(-clamp(r[6]!)), Math.atan2(r[3]!, r[0]!)]
}


export class EmoteSkeleton {
  private readonly bones: MeshBone[]
  private readonly index = new Map<string, number>()
  private readonly offsets: [number, number, number][]
  private readonly rest: Matrix[]

  private constructor(bones: MeshBone[]) {
    this.bones = bones
    bones.forEach((bone, i) => this.index.set(bone.name.toLowerCase(), i))
    this.offsets = bones.map((bone) => {
      const parentIndex = bone.parent ? this.index.get(bone.parent.toLowerCase()) : undefined
      const parent = parentIndex === undefined ? undefined : bones[parentIndex]
      return parent
        ? [bone.pivot[0] - parent.pivot[0], bone.pivot[1] - parent.pivot[1], bone.pivot[2] - parent.pivot[2]]
        : [bone.pivot[0], bone.pivot[1], bone.pivot[2]]
    })
    this.rest = this.bake(null, 0)
  }

  static of(geometry: unknown): EmoteSkeleton | null {
    const mesh = readCosmeticMesh(geometry)
    if (!mesh) return null
    const skeleton = new EmoteSkeleton(mesh.bones)
    return skeleton.usable() ? skeleton : null
  }

  
  usable(): boolean {
    return Object.keys(EMOTE_PARTS).some((name) => this.boneIndex(name) >= 0)
  }

  private boneIndex(name: string): number {
    const direct = this.index.get(name)
    if (direct !== undefined) return direct
    for (const [alias, canonical] of Object.entries(ALIASES)) {
      if (canonical !== name) continue
      const found = this.index.get(alias)
      if (found !== undefined) return found
    }
    return -1
  }

  private bake(clip: AnimationClip | null, seconds: number): Matrix[] {
    const out: (Matrix | undefined)[] = new Array(this.bones.length)
    const visit = (i: number, trail: Set<number>): Matrix => {
      const done = out[i]
      if (done) return done
      const bone = this.bones[i]!
      const pose = clip ? poseOf(clip, bone.name, seconds) : null
      let local = rotation(radians(-bone.rotation[0]), radians(bone.rotation[1]), radians(-bone.rotation[2]))
      if (pose) {
        
        
        
        const [px, py, pz] = pose.rotation
        if (px || py || pz) local = multiply(local, rotation(radians(px), radians(py), radians(pz)))
        const [sx, sy, sz] = pose.scale
        for (let row = 0; row < 3; row++) {
          local[row * 4] = local[row * 4]! * sx
          local[row * 4 + 1] = local[row * 4 + 1]! * sy
          local[row * 4 + 2] = local[row * 4 + 2]! * sz
        }
      }
      const offset = this.offsets[i]!
      local[3] = offset[0] + (pose ? pose.position[0] : 0)
      local[7] = offset[1] + (pose ? pose.position[1] : 0)
      local[11] = offset[2] + (pose ? pose.position[2] : 0)
      const parentIndex = bone.parent ? (this.index.get(bone.parent.toLowerCase()) ?? -1) : -1
      
      const matrix =
        parentIndex >= 0 && !trail.has(parentIndex)
          ? multiply(visit(parentIndex, new Set(trail).add(parentIndex)), local)
          : local
      out[i] = matrix
      return matrix
    }
    for (let i = 0; i < this.bones.length; i++) visit(i, new Set([i]))
    return out as Matrix[]
  }

  
  poseAt(clip: AnimationClip, seconds: number): Record<string, PartPose> {
    const now = this.bake(clip, seconds)
    const out: Record<string, PartPose> = {}
    for (const name of Object.keys(EMOTE_PARTS)) {
      const i = this.boneIndex(name)
      if (i < 0) continue
      const m = now[i]!
      const was = this.rest[i]!
      const rows = rowsOf(m)
      out[name] = {
        shift: shiftOf(m, was, GAME_PIVOTS[name]!),
        turn: turnOf(rows),
        matrix: rows,
        pivot: GAME_PIVOTS[name]!,
        gone: isGone(m),
      }
    }
    return out
  }
}
