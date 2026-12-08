
import { REALTIME_CLIENT_NAME, REALTIME_SOCKET_URL, loginPushed } from './realtimePace'

export interface LoginWatch {
  subscribed: () => boolean
  stop: () => void
}


export function watchLoginChannel(channel: string, onPush: () => void, onDown: () => void): LoginWatch {
  let up = false
  let stopped = false
  let stopSocket: (() => void) | null = null
  const down = () => {
    if (!up) return
    up = false
    onDown()
  }
  
  void import('centrifuge')
    .then(({ Centrifuge }) => {
      if (stopped) return
      const c = new Centrifuge(REALTIME_SOCKET_URL, {
        name: REALTIME_CLIENT_NAME,
        minReconnectDelay: 2_000,
        maxReconnectDelay: 15_000,
      })
      const sub = c.newSubscription(channel)
      sub.on('subscribed', () => {
        up = true
      })
      sub.on('subscribing', down)
      sub.on('unsubscribed', down)
      sub.on('publication', (ctx) => {
        if (loginPushed(channel, ctx.channel, ctx.data)) onPush()
      })
      c.on('disconnected', down)
      stopSocket = () => {
        sub.removeAllListeners()
        c.removeAllListeners()
        c.disconnect()
      }
      sub.subscribe()
      c.connect()
    })
    .catch(() => onDown())
  return {
    subscribed: () => up,
    stop: () => {
      stopped = true
      up = false
      stopSocket?.()
    },
  }
}
