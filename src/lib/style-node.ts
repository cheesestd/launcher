







export function documentStyleNonce(): string {
  const styles = document.querySelectorAll('style')
  for (const el of styles) {
    if (el.nonce) return el.nonce
  }
  return ''
}

export function createStyleNode(id: string): HTMLStyleElement {
  const el = document.createElement('style')
  el.id = id
  const nonce = documentStyleNonce()
  if (nonce) el.nonce = nonce
  return el
}





export function styleBlocked(el: HTMLStyleElement): boolean {
  return el.isConnected && !el.sheet
}
