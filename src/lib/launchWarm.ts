






import { warmLaunch } from '../ipc/commands'
import type { LaunchAuth } from '../ipc/commands'
import { hasTauri } from '../ipc/tauri'
import { getAccount, launchAuthKind, epochGameNick } from '../state/accounts'
import { useInstalls } from '../state/installs'
import { hasEpochAccount } from './api'
import { whenIdle } from './idle'
import { MS_RENEW_AHEAD_MS, msTokenEndsSoon, warmDue, WARM_QUIET_MS } from './launchWarmRules'
import { noted } from './noted'

const lastWarm = new Map<string, number>()

const installing = () => Object.values(useInstalls.getState().tasks).some((t) => t.state === 'run')

function warmAuth(): LaunchAuth {
  return { kind: launchAuthKind(getAccount(), hasEpochAccount(), false, epochGameNick()) }
}


export function scheduleLaunchWarm(profile: string | null, launching: () => boolean): () => void {
  if (!hasTauri() || !profile) return () => {}
  return whenIdle(
    () => {
      const now = Date.now()
      const facts = { profile, now, last: lastWarm.get(profile), launching: launching(), installing: installing(), hidden: document.hidden }
      if (!warmDue(facts)) return
      lastWarm.set(profile, now)
      void warmLaunch(profile, warmAuth()).catch(noted('launch-warm'))
      const acc = getAccount()
      if (msTokenEndsSoon(acc, now)) void import('../state/msLogin').then((m) => m.ensureMsAuth(acc, MS_RENEW_AHEAD_MS)).catch(noted('launch-warm-token'))
      
      void import('./prelaunchCare').catch(noted('launch-warm-care'))
    },
    WARM_QUIET_MS,
    15_000,
  )
}
