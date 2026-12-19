import './gauge.css'
import { getSeasons, inUpperPeninsula, localDate, seasonDates } from './season.js'
import { drawTrend } from './trend.js'
import { countyAverage, getSeasonAverage } from './averages.js'
import snapshot from './keweenaw.json'

const el = (id) => document.getElementById(id)
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
// Monthly fresh snowfall in inches from Visit Keweenaw's 1978–79 record table.
const record = [0, 49.2, 116.4, 111.4, 53, 52.6, 7.8, 0]
const sum = (values) => values.reduce((a, b) => a + b, 0)
let county = snapshot
let request

function compareSeasons(report, total, format, position, complete, average) {
  const { checked, previousToDate } = report
  const date = new Date(checked + 'T12:00:00Z')
  if (date.getUTCMonth() === 1 && date.getUTCDate() === 29)
    date.setUTCDate(28)
  date.setUTCFullYear(date.getUTCFullYear() - 1)
  const cutoff = date.toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  })
  const gap = total - previousToDate
  const direction = gap > 0 ? 'ahead of' : 'behind'
  el('gaugeGap').textContent = format(Math.abs(gap)) === format(0)
    ? 'Even with last year'
    : format(Math.abs(gap)) + ' ' + direction + ' last year'
  el('priorTotal').textContent = format(previousToDate) +
    (complete ? ' last winter' : ' through ' + cutoff)
  el('priorMark').style.bottom = position(previousToDate)
  el('averageMark').hidden = !Number.isFinite(average)
  el('averageTotal').hidden = !Number.isFinite(average)
  if (!Number.isFinite(average)) {
    el('averageGap').textContent = average === null
      ? '20-year average unavailable' : 'Loading 20-year average…'
    return
  }
  const difference = total - average
  const amount = format(Math.abs(difference))
  el('averageGap').textContent = amount === format(0)
    ? 'On par with average'
    : amount + (difference > 0 ? ' above average' : ' below average')
  const through = new Date(checked + 'T12:00:00Z').toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', timeZone: 'UTC',
  })
  el('averageTotal').textContent = format(average) + ' · 20-year avg.' +
    (complete ? ' per winter' : ' to ' + through)
  el('averageMark').style.bottom = position(average)
}

function drawMonths(names, values, format) {
  const max = Math.max(1, ...values)
  const chart = el('gaugeMonths')
  chart.replaceChildren()
  const show = (i) => {
    el('monthValue').textContent = names[i] + ' · ' + format(values[i])
    for (const [index, bar] of Array.from(chart.children).entries())
      bar.classList.toggle('highlight', index === i)
  }
  names.forEach((name, i) => {
    const bar = document.createElement('button')
    bar.textContent = names.length === 12 ? name[0] : name
    bar.title = name
    bar.disabled = i >= values.length
    if (!bar.disabled) {
      bar.style.setProperty('--amount', values[i] / max)
      bar.setAttribute('aria-label', name + ' snowfall ' + format(values[i]))
      bar.onpointerenter = bar.onfocus = bar.onclick = () => show(i)
    }
    chart.append(bar)
  })
  show(values.length === names.length ? values.indexOf(Math.max(...values)) : values.length - 1)
}

function render(report, metric, selected = 0, tz = 'America/Detroit') {
  const local = Boolean(report.earlier)
  const start = local ? report.startMonth : 9
  const names = months.concat(months).slice(start, start + (local ? 12 : 8))
  const options = [report.monthly, report.previous, report.earlier || record]
  const year = report.year
  const factor = metric ? 2.54 : 1
  const dates = seasonDates(report)
  const today = dates.indexOf(localDate(tz))
  let averages = local ? undefined : dates.map(countyAverage)
  const format = (inches) =>
    Number((inches * factor).toFixed(metric ? 1 : 2)) + (metric ? ' cm' : '″')
  const date = new Date(report.checked + 'T12:00:00Z').toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  })
  const complete = !local && report.checked >= (year + 1) + '-06-01'
  function drawScale() {
    const average = averages ? averages[report.current.length - 1] : averages
    const peak = Math.max(...options.map(sum), average ?? 0) * factor
    const step = local
      ? [1, 2, 5, 10, 20, 25, 50, 100, 150, 200, 250, 500, 1000].find(n => n * 4 >= peak) || Math.ceil(peak / 4)
      : metric ? 250 : 100
    const steps = Math.max(4, Math.ceil(peak / step))
    const position = (value) => (value * factor * 100) / (steps * step) + '%'
    const ticks = el('gaugeTicks')
    ticks.replaceChildren()
    for (let i = 0; i <= steps; i++) {
      const tick = document.createElement('span')
      tick.textContent = i * step + (metric ? ' cm' : '″')
      ticks.append(tick)
    }
    el('recordMark').hidden = local
    if (!local) {
      el('recordMark').style.bottom = position(sum(record))
      el('recordValue').textContent = format(sum(record))
    }
    const total = selected ? sum(options[selected]) : report.current.at(-1)
    el('snowFill').style.height = position(total)
    el('gaugeComparison').hidden = el('priorMark').hidden = selected !== 0
    if (selected === 0) compareSeasons(report, total, format, position, complete, average)
    else el('averageMark').hidden = true
  }

  const seasons = el('seasons')
  function select(index) {
    selected = index
    const values = options[index]
    const total = index ? sum(values) : report.current.at(-1)
    const startYear = !local && index === 2 ? 1978 : year - index
    el('gaugeLabel').textContent = local ? 'Estimated snowfall'
      : index === 2 ? 'Record snowfall'
      : index || complete ? 'Final snowfall' : 'Season snowfall'
    el('gaugeDate').textContent = index === 0
      ? (local ? 'Through ' : 'County report checked ') + date
      : names[0] + ' ' + startYear + ' – ' + names.at(-1) + ' ' + (startYear + Number(start !== 0))
    el('gaugeTotal').textContent = format(total)
    for (const [i, button] of Array.from(seasons.children).entries())
      button.setAttribute('aria-pressed', i === index)
    el('seasonTrend').hidden = index !== 0
    drawScale()
    drawMonths(names, values, format)
  }

  seasons.replaceChildren()
  for (const [i, y] of [year, year - 1, local ? year - 2 : 1978].entries()) {
    const button = document.createElement('button')
    button.textContent = start === 0 ? String(y) : y + '–' + String(y + 1).slice(-2)
    button.onclick = () => select(i)
    seasons.append(button)
  }
  drawTrend(dates, report, averages, factor, format, today)
  select(selected)
  // Preserve the selected date, season tab and month focus when the archive arrives.
  return (value) => {
    averages = value
    drawTrend(dates, report, averages, factor, format, today, el('trendDay').valueAsNumber)
    drawScale()
  }
}

function hasCountyLines(report) {
  const dates = seasonDates(report)
  const { current, prior, checked } = report
  return Array.isArray(current) && Array.isArray(prior) &&
    current.length > 0 && dates[current.length - 1] === (checked > dates.at(-1) ? dates.at(-1) : checked) &&
    prior.length === dates.length && current.every(Number.isFinite) && prior.every(Number.isFinite) &&
    prior[current.length - 1] === report.previousToDate &&
    current.at(-1) === Number(sum(report.monthly).toFixed(2))
}

export async function openGauge(metric, site, tz) {
  const dialog = el('gauge')
  const local = !inUpperPeninsula(site)
  const status = el('seasonStatus')
  const display = dialog.querySelector('.gauge-display')
  dialog.classList.toggle('tracker', local)
  el('gaugeTitle').textContent = local ? 'Season Tracker' : 'Keweenaw Snow Gauge'
  el('countyMethod').hidden = local
  el('trackerMethod').hidden = el('seasonLocation').hidden = status.hidden = !local
  display.hidden = el('seasons').hidden = el('seasonTrend').hidden = local
  if (local) {
    el('seasonLocation').textContent = [site.name, site.region].filter(Boolean).join(', ')
    el('seasonPeriod').textContent = 'The season runs from ' +
      (site.lat < 0 ? 'January to December' : 'July to June') +
      '. Open-Meteo estimates snowfall for the area around the map center.'
    status.querySelector('p').textContent = 'Loading snowfall history…'
    el('seasonRetry').hidden = true
    el('seasonRetry').onclick = () => openGauge(metric, site, tz)
  } else render(county, metric)
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
  request?.abort()
  const controller = new AbortController()
  request = controller
  const signal = controller.signal
  dialog.onclose = () => {
    if (!dialog.open) controller.abort()
  }
  try {
    if (local) {
      const history = await getSeasons(site, tz, signal)
      if (signal.aborted || !dialog.open) return
      const setAverage = render(history, metric, 0, tz)
      status.hidden = true
      display.hidden = el('seasons').hidden = false
      const average = await getSeasonAverage(site, tz, history, signal).catch(() => null)
      if (!signal.aborted && dialog.open) setAverage(average)
      return
    }
    const response = await fetch('/api/keweenaw', { signal })
    if (!response.ok) return
    const latest = await response.json()
    if (
      signal.aborted ||
      !(latest.checked >= county.checked) ||
      !Number.isInteger(latest.year) ||
      !Number.isFinite(latest.previousToDate) ||
      latest.previousToDate < 0 ||
      !Array.isArray(latest.monthly) ||
      !Array.isArray(latest.previous) ||
      latest.monthly.length < 1 ||
      latest.monthly.length > 8 ||
      latest.previous.length !== 8 ||
      ![...latest.monthly, ...latest.previous].every(Number.isFinite) ||
      !hasCountyLines(latest) ||
      JSON.stringify(latest) === JSON.stringify(county)
    ) return
    county = latest
    const selected = Array.from(el('seasons').children)
      .findIndex(button => button.getAttribute('aria-pressed') === 'true')
    if (dialog.open) render(county, metric, selected)
  } catch {
    if (local && !signal.aborted) {
      status.querySelector('p').textContent = 'Snowfall history is unavailable for this location right now.'
      el('seasonRetry').hidden = false
    }
    // The county gauge keeps its dated snapshot when the report is unavailable.
  }
}
