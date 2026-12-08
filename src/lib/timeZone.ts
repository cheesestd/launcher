const IANA_ZONE = /^[A-Za-z]+(\/[A-Za-z0-9_+-]+){1,2}$/


export function validTimeZone(raw: string | null | undefined): string | null {
  const tz = raw?.trim()
  return tz && tz.length <= 64 && IANA_ZONE.test(tz) ? tz : null
}


export function webviewTimeZone(): string | null {
  try {
    return validTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone)
  } catch {
    return null
  }
}
