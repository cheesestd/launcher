import { PxIcon } from './PxIcon'
import { openExt } from '../lib/api'
import { useT } from '../i18n'
import type { AccountAddKind } from '../state/accountAdd'

export type GameAccountKind = Exclude<AccountAddKind, 'epoch'>

const BUY_URL = 'https://www.minecraft.net/get-minecraft'

export function LicenceBuyLink({ className, track }: { className: string; track: string }) {
  const t = useT()
  return (
    <a
      className={className}
      href={BUY_URL}
      data-track={track + '_buy'}
      onClick={(e) => {
        e.preventDefault()
        openExt(BUY_URL)
      }}
    >
      {t('Купить на minecraft.net')}
    </a>
  )
}

export function AccountChoice({ onPick, track }: { onPick: (kind: GameAccountKind) => void; track: string }) {
  const t = useT()
  return (
    <div className="acc-choice">
      <button type="button" className="btn lg primary acc-choice-licence" data-track={track + '_licence'} onClick={() => onPick('microsoft')}>
        <PxIcon name="mc-grass" size={24} />
        {t('Лицензия')}
      </button>
      <button type="button" className="btn lg secondary acc-choice-offline" data-track={track + '_offline'} onClick={() => onPick('offline')}>
        <b>{t('Офлайн')}</b>
        <span>{t('нет Realms и нет лицензионных серверов')}</span>
      </button>
      <LicenceBuyLink className="acc-choice-buy" track={track} />
    </div>
  )
}
