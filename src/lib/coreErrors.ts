import { tx } from '../i18n'



export const CORE_INSTALL_CANCELLED = 'Установка отменена'
export const CORE_LAUNCH_CANCELLED = 'Запуск отменён'
export const CORE_PICK_CANCELLED = 'Отменено'
export const CORE_CANCEL_STEM = 'отмен'
export const CORE_NO_CONNECTION = 'нет связи'

export const errorMessage = (e: unknown): string => (e instanceof Error ? e.message : String(e ?? '')).replace(/^Error:\s*/, '')

export const isPickCancelled = (e: unknown): boolean => String(e).includes(CORE_PICK_CANCELLED)

export const mentionsCancel = (e: unknown): boolean => String(e).includes(CORE_CANCEL_STEM)


export const coreErrorText = (e: unknown): string => tx(errorMessage(e))
