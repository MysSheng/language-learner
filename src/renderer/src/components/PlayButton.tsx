import { useEffect, useRef, useState } from 'react'

// One shared <audio> element so starting a clip stops the previous one.
const player = new Audio()
let currentSetter: ((playing: boolean) => void) | null = null
player.addEventListener('ended', () => currentSetter?.(false))
player.addEventListener('pause', () => currentSetter?.(false))

export function playUrl(url: string, onState?: (playing: boolean) => void): void {
  currentSetter?.(false)
  currentSetter = onState ?? null
  player.src = url
  player.currentTime = 0
  void player.play().then(() => onState?.(true)).catch(() => onState?.(false))
}

export function PlayButton({ url, label, small }: { url?: string; label?: string; small?: boolean }) {
  const [playing, setPlaying] = useState(false)
  const mounted = useRef(true)
  useEffect(() => () => void (mounted.current = false), [])
  if (!url) return null
  return (
    <button
      className={`play ${small ? 'small' : ''} ${playing ? 'playing' : ''}`}
      title={label ?? 'Play lesson audio'}
      onClick={(e) => {
        e.stopPropagation()
        if (playing) {
          player.pause()
          return
        }
        playUrl(url, (p) => mounted.current && setPlaying(p))
      }}
    >
      {playing ? '■' : '▶'}
      {label ? <span>{label}</span> : null}
    </button>
  )
}
