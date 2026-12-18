'use client'

import { useRef, type PointerEvent } from 'react'

export function SheetHandle({ onDismiss }: { onDismiss: () => void }) {
  const start = useRef<{ y: number; pointerId: number } | null>(null)

  function move(event: PointerEvent<HTMLDivElement>) {
    if (!start.current || start.current.pointerId !== event.pointerId) return
    const offset = Math.max(0, event.clientY - start.current.y)
    event.currentTarget.closest<HTMLElement>('.sheet')?.style.setProperty('--sheet-offset', `${offset}px`)
  }

  function finish(event: PointerEvent<HTMLDivElement>) {
    if (!start.current || start.current.pointerId !== event.pointerId) return
    const offset = Math.max(0, event.clientY - start.current.y)
    event.currentTarget.closest<HTMLElement>('.sheet')?.style.setProperty('--sheet-offset', '0px')
    start.current = null
    if (offset > 90) onDismiss()
  }

  return <div
    className="sheet-handle"
    onPointerDown={(event) => {
      start.current = { y: event.clientY, pointerId: event.pointerId }
      event.currentTarget.setPointerCapture(event.pointerId)
    }}
    onPointerMove={move}
    onPointerUp={finish}
    onPointerCancel={finish}
  ><span /></div>
}
