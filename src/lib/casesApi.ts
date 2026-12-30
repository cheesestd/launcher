import { api } from './api'

export interface CaseItemRef {
  code: string
  name: string
  slot: string
  rarity: string
  preview: string | null
}

export interface CaseOdds {
  rarity: string
  weight: number
  left: number
  total: number
}

export interface CaseView {
  id: string
  title: string
  price: number
  color: string
  image: string
  odds: CaseOdds[]
  pityLeft: number
  pity: number
  pityFrom: string | null
  left: number
  total: number
  cover: CaseItemRef[]
  multi: { count: number; price: number } | null
}

export interface CaseContents {
  id: string
  title: string
  odds: CaseOdds[]
  pity: number
  pityFrom: string | null
  pityLeft: number
  items: { item: CaseItemRef; owned: boolean; chance: number }[]
}

export interface CaseReward {
  kind: 'item' | 'rubies'
  item?: CaseItemRef
  dup?: boolean
  amount?: number
}

export interface CaseOpenView {
  kind: 'item' | 'rubies'
  rarity?: string
  top: boolean
  rewards: CaseReward[]
}

export interface CaseOpened {
  ok: boolean
  requestId: string
  caseId: string
  title?: string
  count: number
  price: number
  balance: number
  opens: CaseOpenView[]
  best: string | null
  top: boolean
  pityLeft: number
}

export const loadCases = () => api<{ cases: CaseView[] }>('/cases')
export const loadCaseContents = (id: string) => api<CaseContents>('/cases/' + encodeURIComponent(id))
export const openCase = (
  caseId: string,
  requestId: string,
  count: 1 | 10 = 1,
  expectedPrice?: number,
) =>
  api<CaseOpened>('/cases/open', {
    method: 'POST',
    body: JSON.stringify({
      caseId,
      requestId,
      count,
      ...(typeof expectedPrice === 'number' ? { expectedPrice } : {}),
    }),
  })
export const loadCaseOpening = (requestId: string) =>
  api<CaseOpened>('/cases/openings/' + encodeURIComponent(requestId))

export function newCaseRequestId(): string {
  const c = typeof crypto !== 'undefined' ? crypto : undefined
  return c && 'randomUUID' in c
    ? c.randomUUID().replace(/-/g, '')
    : Math.random().toString(16).slice(2) + Date.now().toString(16)
}

export interface PendingCaseOpening {
  caseId: string
  requestId: string
  count: 1 | 10
  at: number
}

const PENDING_KEY = 'epoch-case-open'
const PENDING_TTL = 24 * 3_600_000

export function noteCaseOpening(caseId: string, requestId: string, count: 1 | 10): void {
  try {
    localStorage.setItem(PENDING_KEY, JSON.stringify({ caseId, requestId, count, at: Date.now() }))
  } catch {}
}

export function forgetCaseOpening(requestId?: string): void {
  try {
    const raw = localStorage.getItem(PENDING_KEY)
    if (!raw) return
    const parsed = JSON.parse(raw) as Partial<PendingCaseOpening> | null
    if (!requestId || parsed?.requestId === requestId) localStorage.removeItem(PENDING_KEY)
  } catch {
    try {
      localStorage.removeItem(PENDING_KEY)
    } catch {}
  }
}

export function readCaseOpening(): PendingCaseOpening | null {
  try {
    const raw = localStorage.getItem(PENDING_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<PendingCaseOpening> | null
    if (
      parsed &&
      typeof parsed.caseId === 'string' &&
      typeof parsed.requestId === 'string' &&
      (parsed.count === 1 || parsed.count === 10) &&
      typeof parsed.at === 'number' &&
      Date.now() - parsed.at < PENDING_TTL
    ) {
      return parsed as PendingCaseOpening
    }
    localStorage.removeItem(PENDING_KEY)
  } catch {
    try {
      localStorage.removeItem(PENDING_KEY)
    } catch {}
  }
  return null
}
