const el = (id) => document.getElementById(id)
const label = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })

// Four even intervals, in the user's display units.
function chartMax(peak) {
  if (!peak) return 1
  const unit = 10 ** Math.floor(Math.log10(peak / 4))
  const step = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find(n => n * unit * 4 >= peak)
  return step * unit * 4
}

export function drawTrend(dates, report, average, factor, format, today, index = report.current.length - 1) {
  const chart = el('seasonTrend')
  const slider = el('trendDay')
  const last = dates.length - 1
  const cutoff = report.current.length - 1
  const series = [
    ['this-season', report.current],
    ['last-season', report.prior],
    ['season-mean', average],
  ].map(([key, values]) => ({
    values,
    key: chart.querySelector('.trend-key .' + key),
    line: chart.querySelector('path.' + key),
    dot: chart.querySelector('#trendCursor .' + key),
  }))
  const peak = Math.max(...series.map(s => s.values?.at(-1) ?? 0)) * factor
  const max = Math.max(factor === 1 ? 0.04 : 0.4, chartMax(peak))
  const x = (i) => last ? i / last : 0
  const y = (amount) => 1 - amount * factor / max
  const endpoint = el('trendEndpoint')
  endpoint.style.left = x(cutoff) * 100 + '%'
  endpoint.style.top = y(report.current.at(-1)) * 100 + '%'
  for (const { values, line, dot, key } of series) {
    dot.hidden = !values
    key.querySelector('b').textContent = values === null ? 'Unavailable' : '…'
    if (!values) {
      line.removeAttribute('d')
      continue
    }
    line.setAttribute('d', values.map((v, i) =>
      (i ? 'L' : 'M') + (x(i) * 1000).toFixed(2) + ' ' + (y(v) * 160).toFixed(2)
    ).join(''))
  }

  const tick = (text) => {
    const span = document.createElement('span')
    span.textContent = text
    return span
  }
  const scale = el('trendScale')
  scale.replaceChildren(...[4, 3, 2, 1, 0].map(i => tick(format(max * i / 4 / factor))))
  const dateLabel = i => label.format(new Date(dates[i]))
  // Today is independent of the latest observation and the movable cursor.
  if (today >= 0) {
    const marker = document.createElement('time')
    marker.id = 'trendToday'
    marker.dateTime = dates[today]
    marker.textContent = 'Today'
    scale.style.setProperty('--today', x(today) * 100 + '%')
    scale.append(marker)
    slider.setAttribute('aria-description', 'Today is ' + dateLabel(today))
  } else {
    slider.removeAttribute('aria-description')
  }
  const intervals = Math.min(4, last)
  el('trendDates').replaceChildren(...Array.from({ length: intervals + 1 },
    (_, i) => tick(dateLabel(Math.round(last * i / (intervals || 1))))))

  function show(i) {
    const date = dateLabel(i)
    endpoint.hidden = i === cutoff
    el('trendDate').textContent = date
    const cursor = el('trendCursor')
    cursor.style.left = x(i) * 100 + '%'
    cursor.classList.toggle('near-today', today >= 0 && Math.abs(i - today) <= 1)
    const summary = [date]
    for (const { values, key, dot } of series) {
      if (!values) continue
      const value = values[i]
      dot.hidden = value === undefined
      if (dot.hidden) {
        key.querySelector('b').textContent = '—'
        summary.push('This season has no report yet')
        continue
      }
      dot.style.top = y(value) * 100 + '%'
      key.querySelector('b').textContent = format(value)
      summary.push(key.textContent)
    }
    slider.value = i
    slider.setAttribute('aria-valuetext', summary.join(', '))
  }
  slider.max = last
  slider.disabled = !last
  let hovering = false
  slider.oninput = () => {
    hovering = false
    show(slider.valueAsNumber)
  }
  slider.onpointermove = (event) => {
    if (event.pointerType !== 'mouse' || event.buttons) return
    hovering = true
    const rect = slider.getBoundingClientRect()
    const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width))
    show(Math.round(last * ratio))
  }
  slider.onpointerleave = (event) => {
    if (event.pointerType === 'mouse' && hovering) show(cutoff)
    hovering = false
  }
  show(index)
}
