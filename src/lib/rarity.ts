import { t } from '../i18n'

export type Rarity = 'COMMON' | 'UNCOMMON' | 'RARE' | 'EPIC' | 'LEGENDARY' | 'MYTHIC' | 'RELIC'

export const RARITY_ORDER: Rarity[] = ['COMMON', 'UNCOMMON', 'RARE', 'EPIC', 'LEGENDARY', 'MYTHIC', 'RELIC']

export const RARITY_TONE: Record<Rarity, string> = {
  COMMON: 'var(--m-rarity-common)',
  UNCOMMON: 'var(--m-rarity-uncommon)',
  RARE: 'var(--m-rarity-rare)',
  EPIC: 'var(--m-rarity-epic)',
  LEGENDARY: 'var(--m-rarity-legendary)',
  MYTHIC: 'var(--m-rarity-mythic)',
  RELIC: 'var(--m-rarity-relic)',
}

export const RARITY_SHORT: Record<Rarity, string> = {
  get COMMON() { return t('Обычная') },
  get UNCOMMON() { return t('Необычная') },
  get RARE() { return t('Редкая') },
  get EPIC() { return t('Эпическая') },
  get LEGENDARY() { return t('Легенда') },
  get MYTHIC() { return t('Миф') },
  get RELIC() { return t('Невозможная') },
}

export function normRarity(value?: string | null): Rarity | undefined {
  const rarity = (value || '').trim().toUpperCase()
  return (RARITY_ORDER as string[]).includes(rarity) ? (rarity as Rarity) : undefined
}

export const swatch = (color?: string | null) => {
  const clean = (color || '').replace(/^#/, '')
  return /^[0-9a-f]{3}([0-9a-f]{3})?$/i.test(clean) ? '#' + clean : '#888888'
}
