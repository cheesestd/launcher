

const ready = new Set<string>()

export const markScreenReady = (id: string): void => void ready.add(id)
export const screenReady = (id: string): boolean => ready.has(id)
