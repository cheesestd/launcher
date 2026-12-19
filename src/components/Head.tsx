import type { CSSProperties } from 'react'
import { headNick, useHead } from '../lib/heads'

export function Head({
  nick,
  size = 32,
  src,
  kind,
  className,
  style,
  alt = '',
  title,
  id,
  uuid,
}: {
  nick?: string
  size?: number
  src?: string | null
  kind?: string
  uuid?: string
  className?: string
  style?: CSSProperties
  alt?: string
  title?: string
  id?: string
}) {
  const url = useHead(headNick(nick, kind), size, src || null, kind, uuid)
  return (
    <img
      id={id}
      src={url}
      alt={alt}
      title={title}
      className={className}
      width={size}
      height={size}
      
      
      style={{ imageRendering: 'pixelated', ...style }}
    />
  )
}
