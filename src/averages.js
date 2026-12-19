import county from './keweenaw-average.json' with { type: 'json' }

export function countyAverage(checked) {
  const [, month, day] = checked.split('-')
  if (month >= '06' && month <= '09') return county.daily['05'][30]
  return county.daily[month][Number(day) - 1]
}

// Sum only the days from each local season's start through the displayed
// month and day. Non-leap Februarys stop on the 28th for a Feb 29 cutoff.
const years = 20
const dayMs = 86400000
const iso = (time) => new Date(time).toISOString().slice(0, 10)

function windows({ year, startMonth, checked }) {
  const [calendarYear, month, day] = checked.split('-').map(Number)
  return Array.from({ length: years }, (_, i) => {
    const offset = years - i
    const y = calendarYear - offset
    const cutoff = Math.min(day, new Date(Date.UTC(y, month, 0)).getUTCDate())
    return {
      from: Date.UTC(year - offset, startMonth, 1),
      to: Date.UTC(y, month - 1, cutoff),
    }
  })
}

export function averageThrough(data, report) {
  const { time, snowfall_sum: snow } = data.daily
  if (data.daily_units.snowfall_sum !== 'cm') throw Error('Unexpected archive units')
  const periods = windows(report)
  let total = 0
  for (const { from, to } of periods) {
    for (let t = from; t <= to; t += dayMs) {
      const i = (t - periods[0].from) / dayMs
      if (time[i] !== iso(t) || !Number.isFinite(snow[i]) || snow[i] < 0)
        throw Error('Incomplete historical snowfall')
      total += snow[i]
    }
  }
  return total / years / 2.54
}

// Keep a small in-memory cache. Never persist location history.
const averages = new Map()
export async function getSeasonAverage(site, tz, report, signal) {
  const periods = windows(report)
  const query = new URLSearchParams({
    latitude: site.lat.toFixed(3),
    longitude: site.lon.toFixed(3),
    start_date: iso(periods[0].from),
    end_date: iso(periods.at(-1).to),
    daily: 'snowfall_sum',
    timezone: tz,
    models: 'era5',
  })
  const key = query + '/' + report.checked
  if (averages.has(key)) return averages.get(key)
  const response = await fetch('https://archive-api.open-meteo.com/v1/archive?' + query, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
  })
  if (!response.ok) throw Error('Archive unavailable')
  const average = averageThrough(await response.json(), report)
  signal.throwIfAborted()
  if (averages.size >= 8) averages.delete(averages.keys().next().value)
  averages.set(key, average)
  return average
}
