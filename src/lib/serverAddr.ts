
export const canonAddr = (addr: string): string => {
  const raw = (addr || '').trim().replace(/\.+$/, '')
  const m = /^(.*):(\d{1,5})$/.exec(raw)
  const host = (m ? m[1] : raw).replace(/\.+$/, '').toLowerCase()
  const port = m ? Number(m[2]) : 25565
  return port === 25565 ? host : host + ':' + port
}

