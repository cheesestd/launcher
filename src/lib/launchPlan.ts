



import type { LaunchOutcome } from '../ipc/commands'

export interface LaunchSteps<A> {
  
  freshen: () => Promise<void>
  
  care: () => Promise<void>
  
  auth: () => Promise<A>
}


export async function prepareLaunch<A>(steps: LaunchSteps<A>): Promise<A> {
  const build = steps.freshen().then(() => steps.care())
  const signedIn = steps.auth()
  const [b, a] = await Promise.allSettled([build, signedIn])
  if (b.status === 'rejected') throw b.reason
  if (a.status === 'rejected') throw a.reason
  return a.value
}


export type NotLaunched = Exclude<LaunchOutcome, 'started'>

export function notLaunched(answer: unknown): NotLaunched | null {
  return answer === 'focused' || answer === 'running' || answer === 'starting' ? answer : null
}


export function notLaunchedNotice(answer: NotLaunched, say: { running: string; starting: string }): string | null {
  if (answer === 'focused') return null
  return answer === 'starting' ? say.starting : say.running
}


export type AfterRaise = { launch: true } | { launch: false; notice: string | null }

export function afterRaise(answer: unknown, say: { running: string; starting: string }): AfterRaise {
  const not = notLaunched(answer)
  return not ? { launch: false, notice: notLaunchedNotice(not, say) } : { launch: true }
}
