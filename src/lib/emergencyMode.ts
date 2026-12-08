

import { runWithoutGpu } from './gpuLite'
import { showToast } from '../state/ui'
import { t } from '../i18n'


const TOAST_DELAY_MS = 2500

export function enterEmergencyMode(): void {
  runWithoutGpu()
  setTimeout(() => {
    showToast(t('Аварийный режим: окно лаунчера открылось без видеоускорения, обычный запуск не загрузился. Анимации могут идти медленнее. После обновления лаунчер снова попробует обычный режим'), 'error', false)
  }, TOAST_DELAY_MS)
}
