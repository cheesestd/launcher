import { describe, expect, test } from 'bun:test'

const store = new Map<string, string>()

Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
  },
  configurable: true,
})

const { launchAuthKind, lookOwner, pinnedOfflineNick, retireElyby, useAccounts } = await import('./accounts')

const acc = (kind: string) => ({ id: 'a1', nick: 'Steve', kind })

describe('launchAuthKind', () => {
  const cases: Array<{ name: string; account: ReturnType<typeof acc> | null; epoch: boolean; expect: string; why: string }> = [
    {
      name: 'offline account while signed into Epoch',
      account: acc('offline'),
      epoch: true,
      expect: 'offline',
      why: 'without a known profile name the session could rename the player, so the chosen offline nick stays plain offline',
    },
    { name: 'offline account without Epoch', account: acc('offline'), epoch: false, expect: 'offline', why: 'nothing else to use' },
    { name: 'epoch account', account: acc('epoch'), epoch: true, expect: 'epoch', why: 'our Yggdrasil session is what the account is for' },
    { name: 'telegram account', account: acc('tg'), epoch: true, expect: 'epoch', why: 'tg is a Epoch login, not a separate nick' },
    {
      name: 'epoch account without a session',
      account: acc('epoch'),
      epoch: false,
      expect: 'offline',
      why: 'no token to issue a session with',
    },
    { name: 'microsoft account', account: acc('microsoft'), epoch: true, expect: 'microsoft', why: 'the licence wins over our session' },
    {
      name: 'leftover ely.by row while signed into Epoch',
      account: acc('elyby'),
      epoch: true,
      expect: 'offline',
      why: 'Ely.by sign-in is removed; a row that slipped past the load migration must still keep its own nick instead of taking the Epoch profile name',
    },
    { name: 'no account at all', account: null, epoch: true, expect: 'epoch', why: 'nothing chose a nick, so the session may name one' },
  ]

  for (const c of cases)
    test(c.name, () => {
      expect(launchAuthKind(c.account, c.epoch), c.why).toBe(c.expect as never)
    })
})

describe('launchAuthKind for an offline account next to a Epoch login', () => {
  const cases: Array<{ name: string; nick: string; epoch: boolean; profile: string; expect: string; why: string }> = [
    {
      name: 'nick equals the Epoch profile name',
      nick: 'Steve',
      epoch: true,
      profile: 'Steve',
      expect: 'epoch',
      why: 'servers with Epoch sign-in only admit a player with our session; the name and the offline UUID stay the same, so nothing changes for offline servers',
    },
    {
      name: 'another nick',
      nick: 'Alex',
      epoch: true,
      profile: 'Steve',
      expect: 'offline',
      why: 'the session would rename the player to the profile name and move them to another UUID, the chosen nick must reach the game',
    },
    {
      name: 'same nick in another case',
      nick: 'steve',
      epoch: true,
      profile: 'Steve',
      expect: 'offline',
      why: 'the offline UUID hashes the exact spelling, a session for Steve would give steve a different UUID than offline play',
    },
    {
      name: 'profile name not known yet',
      nick: 'Steve',
      epoch: true,
      profile: '',
      expect: 'offline',
      why: 'without the profile name there is no proof the session keeps the nick',
    },
    {
      name: 'no Epoch login',
      nick: 'Steve',
      epoch: false,
      profile: 'Steve',
      expect: 'offline',
      why: 'a cached profile name without a session token cannot issue a game session',
    },
  ]

  for (const c of cases)
    test(c.name, () => {
      expect(launchAuthKind({ id: 'a1', nick: c.nick, kind: 'offline' }, c.epoch, false, c.profile), c.why).toBe(c.expect as never)
    })

  test('a licence never takes the Epoch session because of a matching nick', () => {
    expect(launchAuthKind({ id: 'a1', nick: 'Steve', kind: 'microsoft' }, true, false, 'Steve'), 'the Mojang session is what licensed servers check').toBe('microsoft')
  })
})

describe('pinnedOfflineNick', () => {
  const cases: Array<{ epoch: boolean; profile: string; expect: string; why: string }> = [
    { epoch: true, profile: 'Steve', expect: 'Steve', why: 'signed in: the new offline account is created under the profile name the account holds' },
    { epoch: false, profile: 'Steve', expect: '', why: 'signed out: a stale cached name must not lock the field' },
    { epoch: true, profile: '', expect: '', why: 'the name has not arrived yet, the player may type one' },
    { epoch: true, profile: 'Стив', expect: '', why: 'a name Minecraft rejects as an offline nick must not be forced into the field' },
    { epoch: true, profile: 'a_very_long_name_17', expect: '', why: 'longer than 16 characters is not a valid nick' },
  ]
  for (const c of cases)
    test(`${c.epoch ? 'signed in' : 'signed out'} as "${c.profile}"`, () => {
      expect(pinnedOfflineNick(c.epoch, c.profile), c.why).toBe(c.expect)
    })
})

describe('launchAuthKind on a Epoch-only server', () => {
  const cases: Array<{ name: string; account: ReturnType<typeof acc> | null; epoch: boolean; expect: string; why: string }> = [
    {
      name: 'microsoft account',
      account: acc('microsoft'),
      epoch: true,
      expect: 'epoch',
      why: 'OneBlock checks hasJoined on our Yggdrasil: a licence session is never found there and the player is kicked',
    },
    {
      name: 'offline account',
      account: acc('offline'),
      epoch: true,
      expect: 'epoch',
      why: 'an offline nick has no session at all, the gate turns it away too',
    },
    { name: 'epoch account', account: acc('epoch'), epoch: true, expect: 'epoch', why: 'already the right session' },
    {
      name: 'microsoft account without a Epoch session',
      account: acc('microsoft'),
      epoch: false,
      expect: 'offline',
      why: 'not epoch, so the launch stops and asks to sign in instead of starting a game that cannot join',
    },
  ]

  for (const c of cases)
    test(c.name, () => {
      expect(launchAuthKind(c.account, c.epoch, true), c.why).toBe(c.expect as never)
    })
})

describe('single Epoch row', () => {
  const reset = (list: unknown[], active = '') => {
    store.set('m-accounts', JSON.stringify(list))
    store.set('m-active', active)
    useAccounts.setState({ list: list as never, active })
  }

  test('second sign-in replaces the first', () => {
    reset([{ id: 'a1', nick: 'durov', kind: 'epoch', balance: 5000 }], 'a1')
    const acc = useAccounts.getState().add({ nick: 'steve', kind: 'epoch' })
    const list = useAccounts.getState().list
    expect(list.length, 'the launcher holds one Epoch session, so a second row would show it twice').toBe(1)
    expect(list[0].nick, 'the row names whoever is signed in now').toBe('steve')
    expect(list[0].balance, "the previous user's balance must not follow the new login").toBeUndefined()
    expect(acc.id, 'the row keeps its id so the active account stays addressable').toBe('a1')
  })

  test('another user in the same Epoch row is another owner of the cached look', () => {
    reset([{ id: 'a1', nick: 'durov', kind: 'epoch' }], 'a1')
    const before = lookOwner()
    useAccounts.getState().add({ nick: 'steve', kind: 'epoch' })
    expect(useAccounts.getState().active, 'the row keeps its id, so the id alone cannot tell the users apart').toBe('a1')
    expect(lookOwner(), "the previous user's uuid, outfit and still must not show for the new one").not.toBe(before)
  })

  test('a tg row is the same slot as a epoch row', () => {
    reset([{ id: 'a1', nick: 'durov', kind: 'tg' }], 'a1')
    useAccounts.getState().add({ nick: 'durov', kind: 'epoch' })
    expect(useAccounts.getState().list.length, 'tg is the old name of the same Epoch login').toBe(1)
  })

  test('a Microsoft row survives a Epoch sign-in', () => {
    reset([{ id: 'm1', nick: 'qwseMC', kind: 'microsoft' }], 'm1')
    useAccounts.getState().add({ nick: 'durov', kind: 'epoch' })
    const kinds = useAccounts.getState().list.map((a) => a.kind)
    expect(kinds, 'licence accounts carry their own tokens and are unrelated to the site session').toEqual(['microsoft', 'epoch'])
  })

  test('duplicates written by older builds collapse on load', async () => {
    store.set(
      'm-accounts',
      JSON.stringify([
        { id: 'm1', nick: 'qwseMC', kind: 'microsoft' },
        { id: 'a1', nick: 'durov', kind: 'epoch' },
        { id: 'a2', nick: 'durov', kind: 'epoch' },
      ]),
    )
    store.set('m-active', 'a2')
    const { loadState } = await import('./accounts')
    const state = loadState()
    expect(state.list.map((a) => a.id), 'both rows point at the one live session; the active one is the truthful row').toEqual(['m1', 'a2'])
    expect(state.active, 'the surviving row stays active').toBe('a2')
  })
})

describe('retired Ely.by rows', () => {
  const row = (id: string, nick: string, kind: string) => ({ id, nick, kind })
  const cases: Array<{ name: string; list: ReturnType<typeof row>[]; active: string; want: string[]; active2: string; why: string }> = [
    {
      name: 'ely.by row becomes an offline nick',
      list: [row('e1', 'Alex', 'elyby')],
      active: 'e1',
      want: ['e1:offline:Alex'],
      active2: 'e1',
      why: 'the player keeps the nick they played under and Play keeps working without a session the core no longer handles',
    },
    {
      name: 'ely.by row with an offline twin is dropped',
      list: [row('o1', 'Alex', 'offline'), row('e1', 'Alex', 'elyby')],
      active: 'e1',
      want: ['o1:offline:Alex'],
      active2: 'o1',
      why: 'two identical offline rows read as a bug, and the active pointer must move to the survivor instead of dangling',
    },
    {
      name: 'other kinds are untouched',
      list: [row('m1', 'Steve', 'microsoft'), row('a1', 'durov', 'epoch')],
      active: 'a1',
      want: ['m1:microsoft:Steve', 'a1:epoch:durov'],
      active2: 'a1',
      why: 'the migration must not rewrite live licence or Epoch rows',
    },
  ]
  for (const c of cases)
    test(c.name, () => {
      const out = retireElyby(c.list, c.active)
      expect(out.list.map((a) => a.id + ':' + a.kind + ':' + a.nick), c.why).toEqual(c.want)
      expect(out.active, c.why).toBe(c.active2)
    })

  test('ely.by row is migrated on load', async () => {
    store.set('m-accounts', JSON.stringify([{ id: 'e1', nick: 'Alex', kind: 'elyby', uuid: 'ffc8fdc95824509e8a57c99b940fb996' }]))
    store.set('m-active', 'e1')
    const { loadState } = await import('./accounts')
    const state = loadState()
    expect(state.list, 'the stored Ely.by uuid must not follow an offline nick into the game').toEqual([{ id: 'e1', nick: 'Alex', kind: 'offline', avatar: undefined, avatarFrom: undefined }])
    expect(JSON.parse(store.get('m-accounts') || '[]')[0].kind, 'the migration is written back so it runs once').toBe('offline')
  })
})

describe('guest rows from earlier versions', () => {
  test('a guest row is dropped on load and the removal is written back', async () => {
    store.set('m-accounts', JSON.stringify([{ id: 'g1', nick: 'Player6548', kind: 'guest' }, { id: 'o1', nick: 'Alex', kind: 'offline' }]))
    store.set('m-active', 'g1')
    const { loadState } = await import('./accounts')
    const state = loadState()
    expect(state.list.map((a) => a.kind), 'guest mode is gone: without a Epoch sign-in nobody gets into the launcher').toEqual(['offline'])
    expect(JSON.parse(store.get('m-accounts') || '[]').length, 'the migration is written back so it runs once').toBe(1)
  })
})
