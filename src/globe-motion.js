// Compare the full direction of motion so a diagonal shake doesn't need
// to clear the threshold on any one axis.
export function shakeDetector(toss) {
  const peaks = new Map()
  const gravity = {}
  let last = -Infinity
  let ready = 0

  return (event) => {
    const { timeStamp: now, acceleration, accelerationIncludingGravity, rotationRate } = event
    const dt = now - last
    last = now
    let available = false
    function sample(source, vector, threshold) {
      if (!vector.some(Number.isFinite)) return
      available = true
      if (now < ready) return
      const v = vector.map(n => Number.isFinite(n) ? n : 0)
      const speed = Math.hypot(...v)
      if (speed < threshold) return
      const peak = peaks.get(source)
      if (!peak || now - peak.time > 380) {
        peaks.set(source, { time: now, v, speed })
        return
      }
      // Require a reversal, not just a bump or a turn through 90 degrees.
      const dot = v[0] * peak.v[0] + v[1] * peak.v[1] + v[2] * peak.v[2]
      if (now - peak.time < 30 || dot >= -0.35 * speed * peak.speed) return
      peaks.clear()
      ready = now + 480
      const direction = v.reduce((a, b) => Math.abs(a) > Math.abs(b) ? a : b)
      const strength = (peak.speed + speed) / (2 * threshold)
      toss(Math.sign(direction), Math.min(1.3, 0.8 + strength * 0.15))
    }

    const axes = ['x', 'y', 'z']
    sample('linear', axes.map(axis => acceleration?.[axis]), 2.8) // m/s²
    // Check this independently. Some browsers provide zeroes for linear
    // acceleration even as the accelerometer including gravity changes.
    const filtered = axes.map(axis => {
      const raw = accelerationIncludingGravity?.[axis]
      if (!Number.isFinite(raw)) return null
      if (dt > 380 || gravity[axis] == null) gravity[axis] = raw
      const delta = raw - gravity[axis]
      gravity[axis] += delta * (1 - Math.exp(-dt / 140))
      return delta
    })
    sample('filtered', filtered, 3.2)
    sample('rotation', [rotationRate?.alpha, rotationRate?.beta, rotationRate?.gamma], 120)
    return available
  }
}

// Remember the choice for this page, including an explicit opt-out.
let enabled
function supported() {
  return window.isSecureContext && navigator.maxTouchPoints > 0 && window.DeviceMotionEvent
}

async function requestPermission() {
  try {
    if (!DeviceMotionEvent.requestPermission) return 'granted'
    return await DeviceMotionEvent.requestPermission()
  } catch {
    return 'unavailable'
  }
}

// Safari needs permission requested in the tap handler, before the lazy
// globe import or terrain fetch. Listening starts only once the globe mounts.
export function requestGlobeMotion() {
  if (enabled === undefined && supported()) return requestPermission()
}

export function phoneShake(button, hint, toss, signal, permission) {
  if (!supported()) return

  const label = button.querySelector('span')
  const manual = 'Enable motion to shake your phone'
  const activeHint = 'Shake your phone · Drag to rotate'
  let timer, feedback, detect
  function stop() {
    clearTimeout(timer)
    clearTimeout(feedback)
    window.removeEventListener('devicemotion', read)
    detect = null
  }
  function show(active, message) {
    button.setAttribute('aria-pressed', String(active))
    label.textContent = active ? 'Motion on' : 'Enable motion'
    hint(message)
  }
  function disable(message) {
    enabled = false
    stop()
    show(false, message)
  }
  function read(event) {
    const available = detect(event)
    if (available && timer) {
      clearTimeout(timer)
      timer = null
      show(true, activeHint)
    }
  }
  function start() {
    if (document.hidden || detect) return
    detect = shakeDetector((direction, strength) => {
      toss(direction, strength)
      clearTimeout(feedback)
      hint('Shake detected')
      feedback = setTimeout(() => hint(activeHint), 1200)
    })
    show(true, 'Checking phone motion…')
    timer = setTimeout(() => disable('No motion data · Tap to shake'), 3000)
    window.addEventListener('devicemotion', read)
  }
  async function enable(request) {
    button.disabled = true
    const result = await request
    if (signal.aborted) return
    button.disabled = false
    if (result === 'denied') return disable('Motion blocked · Tap to shake')
    if (result !== 'granted') return disable('Motion unavailable · Tap to shake')
    enabled = true
    start()
  }
  function toggle() {
    if (enabled) disable(manual)
    else enable(requestPermission())
  }

  button.hidden = false
  button.disabled = false
  show(false, permission ? 'Checking phone motion…' : manual)
  button.addEventListener('click', toggle, { signal })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop()
    else if (enabled) start()
  }, { signal })
  signal.addEventListener('abort', stop, { once: true })
  if (permission) enable(permission)
  else if (enabled) start()
}
