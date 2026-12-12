import { useEffect, useRef, useState } from 'react'

type Point = { x: number; y: number; p: number }
type Stroke = Point[]

interface Props {
  width: number
  height: number
  guide: 'grid' | 'lines'
  /** Model text drawn faintly underneath for tracing. */
  model: string
  showModel: boolean
  fontFamily?: string
  rtl?: boolean
}

/**
 * Pen / mouse / touch drawing surface with practice guides. Uses pointer events,
 * so pen pressure from a Windows Ink tablet makes the line thicker.
 */
export function HandwritingCanvas({ width, height, guide, model, showModel, fontFamily, rtl }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [strokes, setStrokes] = useState<Stroke[]>([])
  const current = useRef<Stroke | null>(null)

  // Reset when the model text changes.
  useEffect(() => setStrokes([]), [model])

  const draw = () => {
    const canvas = canvasRef.current
    if (!canvas) return
    const dpr = window.devicePixelRatio || 1
    canvas.width = width * dpr
    canvas.height = height * dpr
    const ctx = canvas.getContext('2d')!
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, width, height)

    // Guides
    ctx.strokeStyle = '#e0b4a8'
    ctx.lineWidth = 1
    if (guide === 'grid') {
      ctx.strokeRect(0.5, 0.5, width - 1, height - 1)
      ctx.setLineDash([5, 5])
      ctx.beginPath()
      ctx.moveTo(width / 2, 0)
      ctx.lineTo(width / 2, height)
      ctx.moveTo(0, height / 2)
      ctx.lineTo(width, height / 2)
      ctx.moveTo(0, 0)
      ctx.lineTo(width, height)
      ctx.moveTo(width, 0)
      ctx.lineTo(0, height)
      ctx.stroke()
      ctx.setLineDash([])
    } else {
      const top = height * 0.2
      const mid = height * 0.45
      const base = height * 0.7
      const desc = height * 0.88
      for (const [y, dash] of [
        [top, false],
        [mid, true],
        [base, false],
        [desc, true]
      ] as [number, boolean][]) {
        ctx.setLineDash(dash ? [6, 6] : [])
        ctx.strokeStyle = y === base ? '#c98b7a' : '#e0b4a8'
        ctx.beginPath()
        ctx.moveTo(0, y)
        ctx.lineTo(width, y)
        ctx.stroke()
      }
      ctx.setLineDash([])
    }

    // Model text for tracing
    if (showModel && model) {
      ctx.fillStyle = 'rgba(60, 60, 60, 0.16)'
      ctx.textBaseline = guide === 'grid' ? 'middle' : 'alphabetic'
      ctx.textAlign = 'center'
      ctx.direction = rtl ? 'rtl' : 'ltr'
      const size = guide === 'grid' ? height * 0.8 : height * 0.5
      ctx.font = `${size}px ${fontFamily || 'serif'}`
      if (guide === 'grid') ctx.fillText(model, width / 2, height / 2 + size * 0.04)
      else {
        // Shrink long phrases to fit the line.
        let s = size
        while (s > 12 && ctx.measureText(model).width > width * 0.95) {
          s -= 2
          ctx.font = `${s}px ${fontFamily || 'serif'}`
        }
        ctx.fillText(model, width / 2, height * 0.7)
      }
    }

    // Ink
    ctx.strokeStyle = '#1d2433'
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    const all = current.current ? [...strokes, current.current] : strokes
    const base = guide === 'grid' ? Math.max(3, width / 40) : Math.max(2.5, height / 45)
    for (const stroke of all) {
      if (stroke.length === 1) {
        ctx.beginPath()
        ctx.arc(stroke[0].x, stroke[0].y, base / 2, 0, Math.PI * 2)
        ctx.fillStyle = '#1d2433'
        ctx.fill()
        continue
      }
      for (let i = 1; i < stroke.length; i++) {
        const a = stroke[i - 1]
        const b = stroke[i]
        ctx.lineWidth = base * (0.55 + b.p * 0.9)
        ctx.beginPath()
        ctx.moveTo(a.x, a.y)
        ctx.lineTo(b.x, b.y)
        ctx.stroke()
      }
    }
  }

  useEffect(draw)

  const point = (e: React.PointerEvent<HTMLCanvasElement>): Point => {
    const r = e.currentTarget.getBoundingClientRect()
    const p = e.pointerType === 'pen' ? e.pressure || 0.5 : 0.5
    return { x: e.clientX - r.left, y: e.clientY - r.top, p }
  }

  return (
    <div className="hw-cell">
      <canvas
        ref={canvasRef}
        style={{ width, height, touchAction: 'none' }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          current.current = [point(e)]
          draw()
        }}
        onPointerMove={(e) => {
          if (!current.current) return
          current.current.push(point(e))
          draw()
        }}
        onPointerUp={() => {
          const done = current.current
          current.current = null
          if (done) setStrokes((s) => [...s, done])
        }}
        onPointerCancel={() => {
          current.current = null
          draw()
        }}
      />
      <div className="hw-tools">
        <button className="link" disabled={strokes.length === 0} onClick={() => setStrokes((s) => s.slice(0, -1))}>
          Undo
        </button>
        <button className="link" disabled={strokes.length === 0} onClick={() => setStrokes([])}>
          Clear
        </button>
      </div>
    </div>
  )
}
