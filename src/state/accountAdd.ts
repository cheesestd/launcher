import { create } from 'zustand'
import { openModal } from './ui'

export type AccountAddKind = 'microsoft' | 'offline' | 'epoch'

export const useAccountAdd = create<{ kind: AccountAddKind | null }>(() => ({ kind: null }))



export function openAccountAdd(kind?: AccountAddKind) {
  useAccountAdd.setState({ kind: kind ?? null })
  openModal('accModal')
}
