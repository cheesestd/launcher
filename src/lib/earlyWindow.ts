


import { t } from '../i18n'
import { hasTauri } from '../ipc/tauri'
import { openProfileFolder } from '../ipc/commands'
import type { EarlyWindowNotice } from '../ipc/events'
import { uiChoice } from '../state/confirm'


export const earlyWindowKey = (n: EarlyWindowNotice) => `early-window:${n.profile}:${[...n.mods].sort().join('|')}`

export async function explainEarlyWindow(n: EarlyWindowNotice): Promise<void> {
  if (!n.mods.length) return
  const choice = await uiChoice(
    t(
      'В сборке «{build}» есть моды со своим экраном загрузки игры: {mods}. Игра открывает только один такой экран, а какой — лаунчер за тебя не выбирает. Если игра зависнет на старте и окно так и не появится, оставь в сборке один из этих модов или впиши имя нужного экрана в строку earlyWindowProvider файла config/fml.toml в папке сборки.',
      { build: n.profile, mods: n.mods.join(', ') },
    ),
    {
      title: t('Несколько экранов загрузки'),
      
      confirmLabel: t('Хорошо'),
      cancelLabel: t('Открыть папку сборки'),
      danger: false,
      rememberKey: earlyWindowKey(n),
    },
  )
  if (choice === 'no' && hasTauri()) await openProfileFolder(n.profile).catch(() => {})
}
