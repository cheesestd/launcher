import { create } from 'zustand'
import { t } from '../i18n'

interface ConfirmOpts {
  title?: string
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
  rememberKey?: string
  rememberLabel?: string
  
  
  
  typeToConfirm?: string
  
  altLabel?: string
}





export type ConfirmResult = 'yes' | 'no' | 'dismiss' | 'alt'

interface ConfirmState {
  open: boolean
  message: string
  title: string
  confirmLabel: string
  cancelLabel: string
  danger: boolean
  rememberKey: string | null
  rememberLabel: string
  typeToConfirm: string | null
  altLabel: string | null
  resolver: ((v: ConfirmResult) => void) | null
  close: (v: ConfirmResult, remember?: boolean) => void
}

const skipKey = (key: string) => 'm-skip-' + key

export const isConfirmSkipped = (key: string) => localStorage.getItem(skipKey(key)) === '1'

export function resetConfirmSkip(key: string) {
  localStorage.removeItem(skipKey(key))
}

export const useConfirm = create<ConfirmState>((set, get) => ({
  open: false,
  message: '',
  title: 'Подтверждение',
  confirmLabel: 'Подтвердить',
  cancelLabel: 'Отмена',
  danger: true,
  rememberKey: null,
  rememberLabel: 'Больше не спрашивать',
  typeToConfirm: null,
  altLabel: null,
  resolver: null,
  close: (v, remember) => {
    const { resolver, rememberKey } = get()
    
    if (v === 'yes' && remember && rememberKey) {
      try {
        localStorage.setItem(skipKey(rememberKey), '1')
      } catch {}
    }
    set({ open: false, resolver: null, rememberKey: null })
    if (resolver) resolver(v)
  },
}))

export function uiChoice(message: string, opts: ConfirmOpts = {}): Promise<ConfirmResult> {
  if (opts.rememberKey && isConfirmSkipped(opts.rememberKey)) return Promise.resolve<ConfirmResult>('yes')
  const prev = useConfirm.getState().resolver
  if (prev) prev('dismiss')
  return new Promise((resolve) => {
    useConfirm.setState({
      open: true,
      message,
      title: opts.title || t('Подтверждение'),
      confirmLabel: opts.confirmLabel || t('Подтвердить'),
      cancelLabel: opts.cancelLabel || t('Отмена'),
      danger: opts.danger ?? true,
      rememberKey: opts.rememberKey || null,
      rememberLabel: opts.rememberLabel || t('Больше не спрашивать'),
      typeToConfirm: opts.typeToConfirm?.trim() || null,
      altLabel: opts.altLabel || null,
      resolver: resolve,
    })
  })
}



export function uiConfirm(message: string, opts: ConfirmOpts = {}): Promise<boolean> {
  return uiChoice(message, opts).then((v) => v === 'yes')
}
