import { CloudSnow, CloudRain, CloudFog, CloudLightning, Sun, Moon } from 'lucide'

export function animateWeatherIcon(svg, icon) {
  const loop = { iterations: Infinity }
  const sway = { ...loop, direction: 'alternate', easing: 'ease-in-out' }
  // Lucide draws the cloud first, followed by the individual weather marks.
  const [, ...marks] = svg.children
  if (icon === CloudSnow || icon === CloudRain) {
    const snow = icon === CloudSnow
    const duration = snow ? 1800 : 850
    marks.forEach((mark, i) => {
      // Each snow column has two dots. Send both down the same track,
      // half a cycle apart, with a small drift between columns.
      const y = mark.getPointAtLength(0).y
      const start = (snow ? 13 : 11) - y
      const end = (snow ? 23 : 18) - y
      const drift = snow ? (i < 2 ? -0.9 : 0.9) : 0
      const phase = snow ? Math.floor(i / 2) / 6 + (i % 2) / 2 : i / 3
      mark.animate(
        [
          { transform: `translateY(${start}px)`, opacity: 0 },
          { opacity: 1, offset: 0.18 },
          {
            transform: `translate(${drift}px, ${(start + end) / 2}px)`,
            offset: 0.5,
          },
          { opacity: 1, offset: 0.78 },
          { transform: `translateY(${end}px)`, opacity: 0 },
        ],
        { ...loop, duration, delay: -duration * phase },
      )
    })
  } else if (icon === CloudFog) {
    marks.forEach((mark, i) =>
      mark.animate(
        { transform: ['translateX(-2px)', 'translateX(2px)'] },
        { ...sway, duration: 2400, delay: -2400 * i },
      ),
    )
  } else if (icon === CloudLightning) {
    marks[0].animate(
      { opacity: [0.55, 1, 0.55, 0.55], offset: [0, 0.12, 0.32, 1] },
      { ...loop, duration: 3500 },
    )
  } else if (icon === Sun) {
    svg.animate(
      { transform: ['rotate(0)', 'rotate(360deg)'] },
      { ...loop, duration: 30000 },
    )
  } else {
    const transform =
      icon === Moon
        ? ['rotate(-7deg)', 'rotate(7deg)']
        : ['translateX(-1.5px)', 'translateX(1.5px)']
    svg.animate({ transform }, { ...sway, duration: 3200 })
  }
}

// Native DOM and canvas treatments inspired by the React Bits Counter and Threads demos.
// Roll only changed digits so units and the decimal point stay still.
export function counter(node, value, animate) {
  const next = String(value)
  const old = node.dataset.number
  if (old === next) return
  node.dataset.number = next
  const ascending = parseFloat(next) > parseFloat(old)
  const digits = Array.from(next, (char, i) => {
    const before = old?.[old.length - next.length + i]
    if (
      !animate ||
      before === char ||
      !/[0-9]/.test(char) ||
      !before ||
      !/[0-9]/.test(before)
    )
      return char
    const cell = document.createElement('span')
    cell.className = 'digit'
    const reel = document.createElement('span')
    reel.dataset.before = before
    reel.textContent = char
    cell.append(reel)
    const sign = ascending ? 1 : -1
    reel.style.setProperty('--from', -sign * 100 + '%')
    const animation = reel.animate(
      [
        { transform: 'translateY(' + sign * 100 + '%)' },
        { transform: 'translateY(0)' },
      ],
      { duration: 290, easing: 'cubic-bezier(.2,.74,.28,1)' },
    )
    animation.onfinish = () => cell.replaceWith(char)
    return cell
  })
  node.replaceChildren(...digits)
}

export function createThreads(canvas) {
  const container = canvas.parentElement
  const ctx = canvas.getContext('2d')
  let frame,
    visible = false,
    enabled = false,
    speed = 0,
    direction = 1,
    phase = 0,
    last = 0
  const pointer = { x: 0, y: 0, strength: 0, target: 0 }
  container.addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect()
    pointer.x = e.clientX - r.left
    pointer.y = e.clientY - r.top
    pointer.target = 1
  })
  for (const type of ['pointerleave', 'pointerup', 'pointercancel'])
    container.addEventListener(type, () => (pointer.target = 0))
  function draw(t) {
    frame = requestAnimationFrame(draw)
    if (t - last < 32) return
    phase +=
      direction *
      Math.min(0.06, (t - last) / 1000) *
      (0.23 + Math.min(speed, 45) * 0.035)
    last = t
    const w = canvas.clientWidth,
      h = canvas.clientHeight,
      dpr = Math.min(2, devicePixelRatio)
    if (
      canvas.width !== Math.round(w * dpr) ||
      canvas.height !== Math.round(h * dpr)
    ) {
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    pointer.strength += (pointer.target - pointer.strength) * 0.14
    ctx.clearRect(0, 0, w, h)
    const grad = ctx.createLinearGradient(0, 0, w, 0)
    grad.addColorStop(0, '#73cbff08')
    grad.addColorStop(0.34, '#74bfff25')
    grad.addColorStop(0.58, '#8bdfff80')
    grad.addColorStop(0.85, '#66baff38')
    grad.addColorStop(1, '#86dbff77')
    ctx.strokeStyle = grad
    ctx.lineWidth = 0.8
    for (let j = 0; j < 25; j++) {
      const a = j / 24
      ctx.beginPath()
      for (let x = 0; x <= w + 3; x += 3) {
        const u = x / w
        let y =
          h *
          (0.68 +
            (a - 0.5) * 0.29 +
            0.155 * Math.sin(u * 6.5 + phase + a * 1.3) +
            0.075 * Math.sin(u * 11.7 - phase * 0.65 - 2 * a))
        const dx = x - pointer.x,
          dy = y - pointer.y
        y += pointer.strength * dy * Math.exp(-(dx * dx + dy * dy) / 3200)
        ctx.lineTo(x, y)
      }
      ctx.stroke()
    }
  }
  function sync() {
    cancelAnimationFrame(frame)
    if (enabled && visible && !document.hidden && speed > 0)
      frame = requestAnimationFrame(draw)
    else ctx.clearRect(0, 0, canvas.width, canvas.height)
  }
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    sync()
  }).observe(canvas)
  document.addEventListener('visibilitychange', sync)
  return (c, animate) => {
    enabled = animate
    speed = c.wind_speed_10m || 0
    direction = c.wind_direction_10m > 180 ? 1 : -1
    sync()
  }
}
