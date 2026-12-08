import { Euler, Matrix4, Quaternion, Vector3 } from 'three'
import type { Object3D } from 'three'
import { poseOf, type AnimationClip } from './cosmeticAnimation'
import { EMOTE_PARTS, EmoteSkeleton } from './emoteSkeleton'
import type { EmoteSequence } from './emoteSequence'


const PART_BY_BONE: Record<string, string> = {
  head: 'head',
  body: 'body',
  arm_left: 'leftArm',
  left_arm: 'leftArm',
  arm_right: 'rightArm',
  right_arm: 'rightArm',
  leg_left: 'leftLeg',
  left_leg: 'leftLeg',
  leg_right: 'rightLeg',
  right_leg: 'rightLeg',
}

const radians = (degrees: number) => (degrees * Math.PI) / 180

interface Placed {
  visible: boolean
  rotation: { x: number; y: number; z: number; order: string }
  position: { x: number; y: number; z: number; set(x: number, y: number, z: number): void }
  userData: Record<string, unknown>
}

interface Figure {
  skin: Record<string, Placed>
  position: { y: number }
  cape?: Object3D
}


const CAPE_REST = new Euler((10.8 * Math.PI) / 180, Math.PI, 0, 'XYZ')
function followBody(figure: Figure): void {
  const cape = figure.cape
  const body = figure.skin.body as unknown as Object3D | undefined
  if (!cape || !body) return
  const br = restOf(body as unknown as Placed)
  const cr = restOf(cape as unknown as Placed)
  const restM = new Matrix4().compose(new Vector3(cr[0], cr[1], cr[2]), new Quaternion().setFromEuler(CAPE_REST), new Vector3(1, 1, 1))
  
  
  
  const skin = figure.skin as unknown as Object3D
  const skinM = new Matrix4().compose(skin.position, skin.quaternion, skin.scale)
  const delta = skinM
    .clone()
    .multiply(new Matrix4().makeTranslation(body.position.x, body.position.y, body.position.z))
    .multiply(new Matrix4().makeRotationFromEuler(body.rotation))
    .multiply(new Matrix4().makeTranslation(-br[0], -br[1], -br[2]))
    .multiply(skinM.clone().invert())
  delta.multiply(restM).decompose(cape.position, cape.quaternion, new Vector3())
}

export const GONE_KEY = 'epochGone'


function showPart(part: Placed, gone: boolean): void {
  const taken = Boolean(part.userData[GONE_KEY])
  if (gone === taken || (gone && !part.visible)) return
  part.userData[GONE_KEY] = gone
  part.visible = !gone
}


export const REST_KEY = 'epochRest'

function restOf(part: Placed): [number, number, number] {
  const known = part.userData[REST_KEY] as [number, number, number] | undefined
  if (known) return known
  const rest: [number, number, number] = [part.position.x, part.position.y, part.position.z]
  part.userData[REST_KEY] = rest
  return rest
}


export class CosmeticEmote {
  speed = 1
  paused = false
  progress = 0
  readonly controlsLegs = true
  private readonly skeleton: EmoteSkeleton | null

  constructor(
    private readonly sequence: EmoteSequence,
    geometry?: unknown,
    
    private readonly axes: 'model' | 'mod' = 'model',
  ) {
    this.skeleton = geometry ? EmoteSkeleton.of(geometry) : null
  }

  update(player: unknown, deltaTime: number): void {
    if (!this.paused) this.progress += deltaTime * this.speed
    const figure = player as Figure
    const clip = this.sequence.clipAt(this.progress)
    const seconds = this.sequence.timeAt(this.progress)
    if (this.skeleton) {
      this.skeletal(figure, clip, seconds)
      followBody(figure)
      return
    }
    const mod = this.axes === 'mod'
    for (const [bone, part] of Object.entries(PART_BY_BONE)) {
      const pose = poseOf(clip, bone, seconds)
      const target = figure.skin[part]
      if (!pose || !target) continue
      target.rotation.order = 'ZYX'
      
      
      const flip = mod ? -1 : 1
      target.rotation.x = radians(flip * pose.rotation[0])
      target.rotation.y = radians(-pose.rotation[1])
      target.rotation.z = radians(-flip * pose.rotation[2])
    }
    
    const root = poseOf(clip, 'root', seconds) ?? poseOf(clip, 'body', seconds)
    if (root) figure.position.y = mod ? -root.position[1] : root.position[1]
    followBody(figure)
  }

  private skeletal(figure: Figure, clip: AnimationClip, seconds: number): void {
    const poses = this.skeleton!.poseAt(clip, seconds)
    for (const [bone, partName] of Object.entries(EMOTE_PARTS)) {
      const pose = poses[bone]
      const part = figure.skin[partName]
      if (!pose || !part) continue
      showPart(part, pose.gone)
      if (partName === 'body' && figure.cape) showPart(figure.cape as unknown as Placed, pose.gone)
      const rest = restOf(part)
      part.rotation.order = 'ZYX'
      part.rotation.x = pose.turn[0]
      part.rotation.y = -pose.turn[1]
      part.rotation.z = -pose.turn[2]
      
      
      
      
      
      const gap = [rest[0] - pose.pivot[0], -rest[1] - pose.pivot[1], -rest[2] - pose.pivot[2]]
      const m = pose.matrix
      const turned = [
        m[0]! * gap[0]! + m[1]! * gap[1]! + m[2]! * gap[2]! - gap[0]!,
        m[3]! * gap[0]! + m[4]! * gap[1]! + m[5]! * gap[2]! - gap[1]!,
        m[6]! * gap[0]! + m[7]! * gap[1]! + m[8]! * gap[2]! - gap[2]!,
      ]
      part.position.set(
        rest[0] + pose.shift[0] + turned[0]!,
        rest[1] - pose.shift[1] - turned[1]!,
        rest[2] - pose.shift[2] - turned[2]!,
      )
    }
  }
}


export function emoteClip(
  clips: Record<string, AnimationClip>,
  name?: string,
): AnimationClip | null {
  if (name && clips[name]) return clips[name] as AnimationClip
  const list = Object.values(clips)
  if (!list.length) return null
  return list.find((clip) => clip.loop) ?? (list[0] as AnimationClip)
}
