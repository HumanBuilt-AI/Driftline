import './gauge.css'
import snapshot from './keweenaw.json'

const el = (id) => document.getElementById(id)
const months = ['Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May']
// Monthly fresh snowfall in inches from Visit Keweenaw's 1978–79 record table.
const record = [0, 49.2, 116.4, 111.4, 53, 52.6, 7.8, 0]
const sum = (values) => values.reduce((a, b) => a + b, 0)
let report = snapshot
let request

function compareSeasons(total, format, position, complete) {
  const { checked, previousToDate } = report
  const date = new Date(checked + 'T12:00:00Z')
  if (date.getUTCMonth() === 1 && date.getUTCDate() === 29)
    date.setUTCDate(28)
  date.setUTCFullYear(date.getUTCFullYear() - 1)
  const cutoff = date.toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  })
  const gap = Number((total - previousToDate).toFixed(2))
  const direction = gap > 0 ? 'ahead of' : 'behind'
  el('gaugeGap').textContent = gap === 0
    ? 'Even with last year'
    : format(Math.abs(gap)) + ' ' + direction + ' last year'
  el('priorTotal').textContent = format(previousToDate) +
    (complete ? ' last winter' : ' through ' + cutoff)
  el('priorMark').style.bottom = position(previousToDate)
}

function drawMonths(values, format) {
  const max = Math.max(1, ...values)
  const chart = el('gaugeMonths')
  chart.replaceChildren()
  const show = (i) => {
    el('monthValue').textContent = months[i] + ' · ' + format(values[i])
    for (const [index, bar] of Array.from(chart.children).entries())
      bar.classList.toggle('highlight', index === i)
  }
  months.forEach((name, i) => {
    const bar = document.createElement('button')
    bar.textContent = name
    bar.disabled = i >= values.length
    if (!bar.disabled) {
      bar.style.setProperty('--amount', values[i] / max)
      bar.setAttribute('aria-label', name + ' snowfall ' + format(values[i]))
      bar.onpointerenter = bar.onfocus = bar.onclick = () => show(i)
    }
    chart.append(bar)
  })
  show(values.length === 8 ? values.indexOf(Math.max(...values)) : values.length - 1)
}

export async function openGauge(metric) {
  const dialog = el('gauge')
  const format = (inches) =>
    Number((inches * (metric ? 2.54 : 1)).toFixed(metric ? 1 : 2)) +
    (metric ? ' cm' : '″')
  let selected = 0
  function select(index) {
    selected = index
    const values = [report.monthly, report.previous, record][index]
    const total = sum(values)
    const year = report.year
    const date = new Date(report.checked + 'T12:00:00Z').toLocaleDateString('en-US', {
      month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
    })
    const complete = report.checked >= (year + 1) + '-06-01'
    const labels = [complete ? 'Final snowfall' : 'Season snowfall', 'Final snowfall', 'Record snowfall']
    el('gaugeLabel').textContent = labels[index]
    el('gaugeDate').textContent = [
      'County report checked ' + date,
      'October ' + (year - 1) + ' – May ' + year,
      'October 1978 – May 1979',
    ][index]
    el('gaugeTotal').textContent = format(total)
    el('recordValue').textContent = format(sum(record))
    const seasons = el('seasons')
    for (const [i, start] of [year, year - 1, 1978].entries()) {
      const button = seasons.children[i]
      button.textContent = start + '–' + String(start + 1).slice(-2)
      button.setAttribute('aria-pressed', i === index)
    }

    // Keep a common vertical scale across winters, independent of each bar chart.
    const step = metric ? 250 : 100
    const factor = metric ? 2.54 : 1
    const peak = Math.max(sum(record), sum(report.monthly), sum(report.previous))
    const steps = Math.ceil((peak * factor) / step)
    const position = (value) => (value * factor * 100) / (steps * step) + '%'
    el('snowFill').style.height = position(total)
    el('recordMark').style.bottom = position(sum(record))
    el('gaugeComparison').hidden = el('priorMark').hidden = index !== 0
    if (index === 0) compareSeasons(total, format, position, complete)
    const ticks = el('gaugeTicks')
    ticks.replaceChildren()
    for (let i = 0; i <= steps; i++) {
      const tick = document.createElement('span')
      tick.textContent = i * step + (metric ? ' cm' : '″')
      ticks.append(tick)
    }
    drawMonths(values, format)
  }

  el('seasons').replaceChildren()
  for (let i = 0; i < 3; i++) {
    const button = document.createElement('button')
    button.onclick = () => select(i)
    el('seasons').append(button)
  }
  select(0)
  dialog.showModal()
  dialog.scrollTop = 0
  request?.abort()
  request = new AbortController()
  try {
    const response = await fetch('/api/keweenaw', { signal: request.signal })
    if (!response.ok) return
    const latest = await response.json()
    if (
      !(latest.checked >= report.checked) ||
      !Number.isInteger(latest.year) ||
      !Number.isFinite(latest.previousToDate) ||
      latest.previousToDate < 0 ||
      !Array.isArray(latest.monthly) ||
      !Array.isArray(latest.previous) ||
      latest.monthly.length < 1 ||
      latest.monthly.length > 8 ||
      latest.previous.length !== 8 ||
      ![...latest.monthly, ...latest.previous].every(Number.isFinite) ||
      JSON.stringify(latest) === JSON.stringify(report)
    ) return
    report = latest
    if (dialog.open) select(selected)
  } catch {
    // The dated snapshot remains usable when the report cannot be loaded.
  }
}
