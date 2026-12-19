import rings from './upper-peninsula.json' with { type: 'json' }

// Dissolved 2024 Census cartographic boundaries of the 15 U.P. counties.
// Even-odd crossing includes islands and excludes holes.
export function inUpperPeninsula({ lat, lon }) {
  if (lat < 45 || lat > 49 || lon < -91 || lon > -83) return false
  let inside = false
  for (const ring of rings) {
    for (let i = 1; i < ring.length; i++) {
      const [x, y] = ring[i - 1]
      const [u, v] = ring[i]
      if ((y > lat) !== (v > lat) && lon < x + ((lat - y) * (u - x)) / (v - y))
        inside = !inside
    }
  }
  return inside
}

const iso = (date) => date.toISOString().slice(0, 10)
const day = 86400000

// Work with calendar days in the map center's timezone. UTC is only used
// for date arithmetic so a daylight-saving change never skips a day.
export function localDate(tz, now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz }).formatToParts(now)
  const today = Object.fromEntries(parts.map(({ type, value }) => [type, Number(value)]))
  return iso(new Date(Date.UTC(today.year, today.month - 1, today.day)))
}

export function seasonWindow(lat, tz, now = new Date()) {
  const end = new Date(Date.parse(localDate(tz, now)) - day)
  const startMonth = lat < 0 ? 0 : 6
  const year = end.getUTCFullYear() - Number(end.getUTCMonth() < startMonth)
  const start = new Date(Date.UTC(year - 2, startMonth, 1))
  return { year, startMonth, start: iso(start), end: iso(end) }
}

// Both historical lines span the full calendar, including the county's
// shorter October–May season, regardless of the latest observation.
export function seasonDates({ year, startMonth = 9 }) {
  const start = Date.UTC(year, startMonth, 1)
  const end = Date.UTC(year + 1, startMonth === 9 ? 5 : startMonth, 1)
  return Array.from({ length: (end - start) / day }, (_, i) => iso(new Date(start + i * day)))
}

export function summarizeSeasons(data, { year, startMonth, start, end }) {
  const { time, snowfall_sum: snow } = data.daily
  if (data.daily_units.snowfall_sum !== 'cm' || snow.length !== time.length)
    throw Error('Unexpected snowfall data')
  let last = snow.length - 1
  while (last >= 0 && snow[last] == null) last--
  const checked = time[last]
  const endTime = Date.parse(checked)
  if (!(endTime <= Date.parse(end)) || Date.parse(end) - endTime > 7 * day ||
      endTime < Date.UTC(year, startMonth, 1))
    throw Error('Recent snow history is unavailable')

  const seasons = [[], [], []]
  const current = []
  const lastWinter = new Map()
  let running = 0
  const first = Date.parse(start)
  for (let i = 0; i <= last; i++) {
    const date = new Date(first + i * day)
    if (time[i] !== iso(date) || !Number.isFinite(snow[i]) || snow[i] < 0)
      throw Error('Incomplete daily snowfall data')
    const seasonYear = date.getUTCFullYear() - Number(date.getUTCMonth() < startMonth)
    const season = seasons[year - seasonYear]
    const month = (date.getUTCMonth() + 12 - startMonth) % 12
    const inches = snow[i] / 2.54
    season[month] = (season[month] || 0) + inches
    if (month === 0 && date.getUTCDate() === 1) running = 0
    running += inches
    const key = time[i].slice(5)
    if (season === seasons[1]) lastWinter.set(key, running)
    if (season === seasons[0]) current.push(running)
  }
  const prior = seasonDates({ year, startMonth }).map(date => {
    const key = date.slice(5)
    return lastWinter.get(key === '02-29' ? '02-28' : key)
  })
  const [monthly, previous, earlier] = seasons
  const previousToDate = prior[current.length - 1]
  return { year, checked, startMonth, monthly, previous, earlier, current, prior, previousToDate }
}

let recent
export async function getSeasons(site, tz, signal) {
  const range = seasonWindow(site.lat, tz)
  const url = 'https://archive-api.open-meteo.com/v1/archive?' +
    new URLSearchParams({
      latitude: site.lat.toFixed(3),
      longitude: site.lon.toFixed(3),
      start_date: range.start,
      end_date: range.end,
      daily: 'snowfall_sum',
      timezone: tz,
    })
  if (recent?.url === url && Date.now() < recent.expires) return recent.report
  const response = await fetch(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
  })
  if (!response.ok) throw Error('Archive unavailable')
  const report = summarizeSeasons(await response.json(), range)
  signal.throwIfAborted()
  recent = { url, report, expires: Date.now() + 3600000 }
  return report
}
