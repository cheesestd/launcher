

export const noted =
  (where: string) =>
  (e: unknown): void => {
    console.warn(`[${where}]`, e)
  }
