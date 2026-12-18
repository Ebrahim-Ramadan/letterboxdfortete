'use client'

import { useRef, useState } from 'react'
import { Check, X, ZoomIn } from 'lucide-react'
import { SheetHandle } from '@/components/sheet-handle'

type AvatarCropperProps = {
  src: string
  onCancel: () => void
  onSave: (avatar: string) => void
}

type ImageLayout = {
  width: number
  height: number
  frameSize: number
  naturalWidth: number
  naturalHeight: number
}

type DragOrigin = {
  pointerId: number
  clientX: number
  clientY: number
  offsetX: number
  offsetY: number
}

export function AvatarCropper({ src, onCancel, onSave }: AvatarCropperProps) {
  const frameRef = useRef<HTMLDivElement>(null)
  const imageRef = useRef<HTMLImageElement>(null)
  const dragRef = useRef<DragOrigin | null>(null)
  const [layout, setLayout] = useState<ImageLayout | null>(null)
  const [zoom, setZoom] = useState(1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [error, setError] = useState('')

  function measureImage() {
    const frame = frameRef.current
    const image = imageRef.current
    if (!frame || !image?.naturalWidth || !image.naturalHeight) return

    const frameSize = frame.getBoundingClientRect().width
    const scale = Math.max(frameSize / image.naturalWidth, frameSize / image.naturalHeight)
    setLayout({
      width: image.naturalWidth * scale,
      height: image.naturalHeight * scale,
      frameSize,
      naturalWidth: image.naturalWidth,
      naturalHeight: image.naturalHeight,
    })
    setZoom(1)
    setOffset({ x: 0, y: 0 })
  }

  function updateOffset(x: number, y: number, nextZoom = zoom) {
    if (!layout) return
    const maxX = Math.max(0, (layout.width * nextZoom - layout.frameSize) / 2)
    const maxY = Math.max(0, (layout.height * nextZoom - layout.frameSize) / 2)
    setOffset({
      x: Math.max(-maxX, Math.min(maxX, x)),
      y: Math.max(-maxY, Math.min(maxY, y)),
    })
  }

  function changeZoom(value: number) {
    setZoom(value)
    updateOffset(offset.x, offset.y, value)
  }

  function handleFrameKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    const step = event.shiftKey ? 24 : 10
    const movement: Record<string, { x: number; y: number }> = {
      ArrowLeft: { x: -step, y: 0 },
      ArrowRight: { x: step, y: 0 },
      ArrowUp: { x: 0, y: -step },
      ArrowDown: { x: 0, y: step },
    }
    const delta = movement[event.key]
    if (!delta) return
    event.preventDefault()
    updateOffset(offset.x + delta.x, offset.y + delta.y)
  }

  function handlePointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (!layout) return
    event.currentTarget.setPointerCapture(event.pointerId)
    dragRef.current = {
      pointerId: event.pointerId,
      clientX: event.clientX,
      clientY: event.clientY,
      offsetX: offset.x,
      offsetY: offset.y,
    }
  }

  function handlePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    updateOffset(drag.offsetX + event.clientX - drag.clientX, drag.offsetY + event.clientY - drag.clientY)
  }

  function saveCrop() {
    const image = imageRef.current
    if (!image || !layout) return

    const scale = layout.width / layout.naturalWidth * zoom
    const sourceSize = layout.frameSize / scale
    const sourceX = Math.max(0, Math.min(layout.naturalWidth - sourceSize, (layout.naturalWidth - sourceSize) / 2 - offset.x / scale))
    const sourceY = Math.max(0, Math.min(layout.naturalHeight - sourceSize, (layout.naturalHeight - sourceSize) / 2 - offset.y / scale))
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 512
    const context = canvas.getContext('2d')
    if (!context) {
      setError('Could not prepare this photo. Try another image.')
      return
    }

    context.drawImage(image, sourceX, sourceY, sourceSize, sourceSize, 0, 0, canvas.width, canvas.height)
    onSave(canvas.toDataURL('image/jpeg', 0.9))
  }

  return (
    <div className="modal-backdrop cropper-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onCancel()}>
      <section className="avatar-cropper sheet" role="dialog" aria-modal="true" aria-labelledby="crop-title">
        <SheetHandle onDismiss={onCancel} />
        <button className="modal-close icon-button" onClick={onCancel} aria-label="Cancel crop"><X size={18} /></button>
        <span className="section-kicker">MAKE IT YOURS</span>
        <h2 id="crop-title">crop your picture</h2>
        <p className="crop-instructions">Drag or use arrow keys to reposition, then zoom until it feels right.</p>
        <div
          ref={frameRef}
          className={`crop-frame ${layout ? 'is-ready' : ''}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={() => { dragRef.current = null }}
          onPointerCancel={() => { dragRef.current = null }}
          role="group"
          tabIndex={0}
          onKeyDown={handleFrameKeyDown}
          aria-label="Square photo crop area. Drag the photo or use arrow keys to adjust its position."
        >
          <img
            ref={imageRef}
            src={src}
            alt="Photo being cropped"
            draggable={false}
            onLoad={measureImage}
            className="crop-image"
            style={layout ? {
              width: `${layout.width * zoom}px`,
              height: `${layout.height * zoom}px`,
              transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`,
            } : undefined}
          />
          <span className="crop-grid" aria-hidden="true" />
        </div>
        <label className="crop-zoom">
          <ZoomIn size={17} aria-hidden="true" />
          <span className="sr-only">Zoom photo</span>
          <input
            type="range"
            min="1"
            max="3"
            step="0.01"
            value={zoom}
            onChange={(event) => changeZoom(Number(event.target.value))}
            disabled={!layout}
          />
          <span className="zoom-value">{Math.round(zoom * 100)}%</span>
        </label>
        {error && <p className="crop-error" role="alert">{error}</p>}
        <div className="crop-actions">
          <button className="crop-cancel" onClick={onCancel}>cancel</button>
          <button className="save-button icon-button" onClick={saveCrop} disabled={!layout}><Check size={16} /> save picture</button>
        </div>
      </section>
    </div>
  )
}
