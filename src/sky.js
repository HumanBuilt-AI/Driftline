const canvas = document.getElementById('sky')
const ctx = canvas.getContext('2d')
const flakes = Array.from({ length: 400 }, () => ({
  x: Math.random(),
  y: Math.random(),
  size: Math.random() ** 2,
  phase: Math.random() * 6,
}))
let frame
export function sky(current, animate) {
  cancelAnimationFrame(frame)
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  const {
    is_day,
    cloud_cover,
    weather_code,
    wind_speed_10m,
    wind_direction_10m,
    snowfall,
  } = current
  document.body.style.setProperty('--sky', is_day ? '#234ba6' : '#122858')
  document.body.style.setProperty(
    '--cover',
    Math.min(0.34, cloud_cover * 0.0034),
  )
  const wet =
    (weather_code >= 51 && weather_code <= 67) ||
    (weather_code >= 80 && weather_code <= 82) ||
    weather_code >= 95
  const snowy = snowfall > 0 || [71, 73, 75, 77, 85, 86].includes(weather_code)
  if ((!snowy && !wet) || !animate || document.hidden) return
  const wind =
    -Math.sin((wind_direction_10m * Math.PI) / 180) * wind_speed_10m * 4
  let prev = performance.now()
  function tick(t) {
    const dt = Math.min(0.06, (t - prev) / 1000)
    prev = t
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (w !== canvas.width || h !== canvas.height) {
      canvas.width = w
      canvas.height = h
    }
    ctx.clearRect(0, 0, w, h)
    const count = Math.min(
      flakes.length,
      Math.floor(((w * h) / 2800) * (wet ? 1 : snowfall * 3 + 0.4)),
    )
    for (let i = 0; i < count; i++) {
      const p = flakes[i],
        s = p.size
      p.x =
        (1 +
          p.x +
          (dt * (wind * (0.4 + s) + Math.sin(t * 0.001 + p.phase) * 10)) / w) %
        1
      p.y = (p.y + (dt * (wet ? 380 : 23 + 55 * s)) / h) % 1
      ctx.fillStyle = 'rgba(236,248,255,' + (0.21 + s * 0.46) + ')'
      ctx.beginPath()
      if (wet) ctx.rect(p.x * w, p.y * h, 0.65, 7)
      else ctx.arc(p.x * w, p.y * h, 0.55 + s * 1.45, 0, Math.PI * 2)
      ctx.fill()
    }
    frame = requestAnimationFrame(tick)
  }
  frame = requestAnimationFrame(tick)
}
