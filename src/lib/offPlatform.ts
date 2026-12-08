
const OFF_PLATFORM_PREFIX = 'off-platform: '




export function offPlatformReason(e: unknown): string | null {
  const text = String((e as { message?: string } | null)?.message ?? e ?? '')
  return text.startsWith(OFF_PLATFORM_PREFIX) ? text.slice(OFF_PLATFORM_PREFIX.length) : null
}
