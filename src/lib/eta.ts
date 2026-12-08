import { intlTag } from '../i18n'
import { hasRelativeFormat } from '../i18n/relative'




export function etaText(seconds: number, tag: string = intlTag()): string {
  if (!Number.isFinite(seconds) || seconds <= 0 || !hasRelativeFormat()) return ''
  const rtf = new Intl.RelativeTimeFormat(tag, { numeric: 'always', style: 'short' })
  if (seconds < 90) return rtf.format(Math.max(5, Math.ceil(seconds / 5) * 5), 'second')
  if (seconds < 90 * 60) return rtf.format(Math.ceil(seconds / 60), 'minute')
  return rtf.format(Math.ceil(seconds / 3600), 'hour')
}
