



import { redactSecrets } from './errorReport'







const USER_PATH =
  /[A-Z]:(?:\\+|\/+)(?:Users|Documents and Settings)(?:\\+|\/+)[^\\/\r\n"'<>|:*?]+|(?:\/var)?\/(?:Users|home)\/[^/\s"'<>]+|(^|[^\w/])~[^\s/\\~"'<>]+(?=[\\/])/gi


export function scrubPaths(s: string): string {
  return s.replace(USER_PATH, (_match, lead: string | undefined) => (lead ?? '') + '<user>')
}



export function scrubText(s: string): string {
  return redactSecrets(scrubPaths(s))
}


export const errorCode = (err: unknown, max = 120): string => scrubText(String(err)).slice(0, max)



export function shortHash(s: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(16).padStart(8, '0')
}


export function buildTag(name: string | null | undefined, catalogSlug?: string | null): string | null {
  if (!name) return null
  if (catalogSlug) return 'catalog:' + String(catalogSlug).slice(0, 80)
  return 'custom:' + shortHash(name)
}
