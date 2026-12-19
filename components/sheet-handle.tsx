'use client'

import { useEffect, useRef } from 'react'

const DISMISS_DISTANCE = 100
const DISMISS_VELOCITY = 0.6
const DISMISS_ANIMATION_MS = 200
// Controls that use their own drag gesture must not move the whole sheet.
const OWN_GESTURE = '.star-picker, .crop-frame, input[type="range"]'

function isScrolledDown(target: EventTarget | null, sheet: HTMLElement) {
  let element = target instanceof Element ? (target as HTMLElement) : null
  while (element) {
    const { overflowY } = getComputedStyle(element)
    const scrolls = (overflowY === 'auto' || overflowY === 'scroll') && element.scrollHeight > element.clientHeight + 1
    if (scrolls && element.scrollTop > 0) return true
    if (element === sheet) break
    element = element.parentElement
  }
  return false
}

// Bottom-sheet drag handle. Dragging the handle, or pulling the sheet itself down from
// anywhere while its content is at the top, closes it like an iPhone drawer.
export function SheetHandle({ onDismiss }: { onDismiss: () => void }) {
  const handleRef = useRef<HTMLDivElement>(null)
  const dismissRef = useRef(onDismiss)
  useEffect(() => { dismissRef.current = onDismiss })

  useEffect(() => {
    const handle = handleRef.current
    const sheet = handle?.closest<HTMLElement>('.sheet')
    if (!handle || !sheet) return
    const sheetEl: HTMLElement = sheet

    let startX = 0
    let startY = 0
    let lastY = 0
    let lastTime = 0
    let velocity = 0
    let offset = 0
    let tracking = false
    let decided = false
    let dragging = false
    let canStart = false
    let closing = false
    let mousePointer: number | null = null

    function setOffset(value: number) {
      offset = value
      sheetEl.style.setProperty('--sheet-offset', `${value}px`)
    }
    function track(y: number) {
      const now = performance.now()
      if (now > lastTime) velocity = (y - lastY) / (now - lastTime)
      lastY = y
      lastTime = now
    }
    function finish(cancelled: boolean) {
      sheetEl.classList.remove('sheet-dragging')
      const shouldClose = !cancelled && (offset > DISMISS_DISTANCE || velocity > DISMISS_VELOCITY)
      tracking = false
      decided = false
      dragging = false
      if (shouldClose) {
        closing = true
        setOffset(sheetEl.offsetHeight + 40)
        window.setTimeout(() => dismissRef.current(), DISMISS_ANIMATION_MS)
      } else {
        setOffset(0)
      }
    }

    function onTouchStart(event: TouchEvent) {
      if (closing || event.touches.length !== 1) return
      const target = event.target
      if (target instanceof Element && target.closest(OWN_GESTURE)) return
      const touch = event.touches[0]
      startX = touch.clientX
      startY = touch.clientY
      lastY = startY
      lastTime = performance.now()
      velocity = 0
      tracking = true
      decided = false
      dragging = false
      canStart = handle!.contains(target as Node) || !isScrolledDown(target, sheetEl)
    }
    function onTouchMove(event: TouchEvent) {
      if (!tracking || closing) return
      const touch = event.touches[0]
      const dx = touch.clientX - startX
      const dy = touch.clientY - startY
      if (!decided) {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return
        decided = true
        if (canStart && dy > 0 && Math.abs(dy) > Math.abs(dx)) {
          dragging = true
          sheetEl.classList.add('sheet-dragging')
        } else {
          tracking = false
          return
        }
      }
      if (!dragging) return
      event.preventDefault()
      track(touch.clientY)
      setOffset(Math.max(0, dy))
    }
    function onTouchEnd() {
      if (tracking && dragging) finish(false)
      tracking = false
    }
    function onTouchCancel() {
      if (tracking && dragging) finish(true)
      tracking = false
    }

    function onMouseDown(event: PointerEvent) {
      if (closing || event.pointerType !== 'mouse' || event.button !== 0) return
      mousePointer = event.pointerId
      startY = event.clientY
      lastY = startY
      lastTime = performance.now()
      velocity = 0
      handle!.setPointerCapture(event.pointerId)
      sheetEl.classList.add('sheet-dragging')
    }
    function onMouseMove(event: PointerEvent) {
      if (mousePointer !== event.pointerId) return
      track(event.clientY)
      setOffset(Math.max(0, event.clientY - startY))
    }
    function onMouseUp(event: PointerEvent) {
      if (mousePointer !== event.pointerId) return
      mousePointer = null
      if (handle!.hasPointerCapture(event.pointerId)) handle!.releasePointerCapture(event.pointerId)
      finish(event.type === 'pointercancel')
    }

    sheetEl.addEventListener('touchstart', onTouchStart, { passive: true })
    sheetEl.addEventListener('touchmove', onTouchMove, { passive: false })
    sheetEl.addEventListener('touchend', onTouchEnd)
    sheetEl.addEventListener('touchcancel', onTouchCancel)
    handle.addEventListener('pointerdown', onMouseDown)
    handle.addEventListener('pointermove', onMouseMove)
    handle.addEventListener('pointerup', onMouseUp)
    handle.addEventListener('pointercancel', onMouseUp)
    return () => {
      sheetEl.removeEventListener('touchstart', onTouchStart)
      sheetEl.removeEventListener('touchmove', onTouchMove)
      sheetEl.removeEventListener('touchend', onTouchEnd)
      sheetEl.removeEventListener('touchcancel', onTouchCancel)
      handle.removeEventListener('pointerdown', onMouseDown)
      handle.removeEventListener('pointermove', onMouseMove)
      handle.removeEventListener('pointerup', onMouseUp)
      handle.removeEventListener('pointercancel', onMouseUp)
      sheetEl.classList.remove('sheet-dragging')
    }
  }, [])

  return <div className="sheet-handle" ref={handleRef}><span /></div>
}

// Closes a sheet when the dim backdrop itself is tapped. It waits for the click (not the press), so
// the tap doesn't fall through to whatever sits underneath once the sheet unmounts, and a drag that
// starts inside the sheet and ends on the backdrop doesn't close it.
let pressedOnBackdrop = false // module-level so a re-render between press and click can't lose it
export function backdropClose(onClose: () => void) {
  return {
    onMouseDown: (event: React.MouseEvent) => { pressedOnBackdrop = event.target === event.currentTarget },
    onClick: (event: React.MouseEvent) => {
      const backdrop = event.currentTarget as HTMLElement
      if (pressedOnBackdrop && event.target === backdrop) {
        if (backdrop.classList.contains('closing')) return
        backdrop.classList.add('closing')
        window.setTimeout(onClose, 190)
      }
      pressedOnBackdrop = false
    },
  }
}
