// Pointer capture keeps a gesture continuous across map labels and edges.
export function gestures(container, view, change, tap) {
  const contacts = new Map()
  let start,
    blocked = false
  function measure() {
    const [a, b] = contacts.values()
    if (!b) return { x: a.clientX, y: a.clientY }
    return {
      x: (a.clientX + b.clientX) / 2,
      y: (a.clientY + b.clientY) / 2,
      d: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)),
    }
  }
  container.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || contacts.size >= 2) return
    if (!contacts.size) blocked = false
    else blocked = true
    e.target.setPointerCapture(e.pointerId)
    contacts.set(e.pointerId, e)
    start = { ...measure(), ...view() }
  })
  container.addEventListener('pointermove', (e) => {
    if (!contacts.has(e.pointerId)) return
    contacts.set(e.pointerId, e)
    const { x, y, d } = measure(),
      dx = x - start.x,
      dy = y - start.y
    if (!blocked && Math.hypot(dx, dy) < 6) return
    blocked = true
    const singleTouch = !d && e.pointerType === 'touch'
    if (singleTouch && Math.abs(dy) > Math.abs(dx)) return
    change({
      angle: start.angle - (d ? 0 : dx * 0.007),
      tilt: start.tilt + (singleTouch ? 0 : dy * 0.005),
      zoom: d ? (start.zoom * d) / start.d : start.zoom,
    })
  })
  function end(e) {
    if (!contacts.delete(e.pointerId)) return
    if (contacts.size) start = { ...measure(), ...view() }
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
    container.addEventListener(type, end)
  container.addEventListener(
    'click',
    (e) => {
      if (blocked && e.detail > 0) e.stopPropagation()
      else if (e.target.tagName === 'CANVAS') tap(e)
    },
    true,
  )
}
