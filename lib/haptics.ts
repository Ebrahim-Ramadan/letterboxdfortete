// Tiny haptics helper. Android/Chrome uses navigator.vibrate; iPhone Safari has no vibrate API, but
// toggling a hidden <input type="checkbox" switch> (iOS 17.4+) produces a system haptic tick.
let label: HTMLLabelElement | null = null

function iosTap() {
  if (typeof document === 'undefined') return
  if (!label) {
    label = document.createElement('label')
    label.setAttribute('aria-hidden', 'true')
    label.style.cssText = 'position:fixed;left:-100px;top:-100px;width:1px;height:1px;opacity:0;pointer-events:none;overflow:hidden'
    const input = document.createElement('input')
    input.type = 'checkbox'
    input.setAttribute('switch', '')
    input.tabIndex = -1
    label.appendChild(input)
    document.body.appendChild(label)
  }
  label.click()
}

export function hapticTick() {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(8)
  else iosTap()
}

export function hapticWin() {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') { navigator.vibrate([30, 50, 30, 50, 60]); return }
  iosTap(); window.setTimeout(iosTap, 90); window.setTimeout(iosTap, 180)
}
