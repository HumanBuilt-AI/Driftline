// The county publishes two October–May calendars, current season first.
const months = ['October', 'November', 'December', 'January', 'February', 'March', 'April', 'May']

// Read the county's Mo. and Yr. columns. The monthly headline can include
// future-dated snow, and the last column measures ground depth.
function runningTotals(table, cutoff, completed) {
  const series = []
  const rows = table.split(/<\/tr\s*>/i)
  for (const row of rows) {
    const cells = [...row.matchAll(/<td\b[^>]*>\s*([^<]*?)\s*<\/td>/gi)]
      .map((match) => match[1])
    if (!cells.length || cells[0] === '-') continue
    if (Number(cells[0]) !== series.length + 1) throw Error('Missing county day')
    const [, , month, season] = cells
    if (
      !/^\d+(\.\d+)?$/.test(month) ||
      !/^\d+(\.\d+)?$/.test(season) ||
      Number(season) < (series.at(-1) ?? completed) ||
      Number((completed + Number(month)).toFixed(2)) !== Number(season)
    ) throw Error('County running totals disagree')
    series.push(Number(season))
    if (series.length === cutoff) return { month: Number(month), series }
  }
  throw Error('Missing county running total')
}

export function parseCounty(html, checked) {
  const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
  const rows = [...text.matchAll(/(\w+) (\d{4}) Snowfall Total: ([\d.]+) inches/g)]
  const totals = [...text.matchAll(/Season Total: ([\d.]+) inches/g)]
  const [calendarYear, month, day] = checked.split('-').map(Number)
  const year = month >= 10 ? calendarYear : calendarYear - 1
  const elapsed = Math.min(8, month >= 10 ? month - 9 : month + 3)
  if (rows.length !== 16 || totals.length !== 2) throw Error('Missing county data')

  function season(index) {
    const values = months.map((name, i) => {
      const [, label, y, value] = rows[index * 8 + i]
      if (label !== name || Number(y) !== year - index + Number(i >= 3))
        throw Error('Unexpected county season')
      return Number(value)
    })
    const sum = values.reduce((a, b) => a + b, 0)
    if (Number(sum.toFixed(2)) !== Number(totals[index][1]) || !Number.isFinite(sum))
      throw Error('County totals disagree')
    return values
  }
  const monthly = season(0).slice(0, elapsed)
  const previous = season(1)
  const tables = html.split(/<caption\b[^>]*>/i).slice(1)
  const current = []
  const prior = []
  let previousTotal = 0
  for (let i = 0; i < months.length; i++) {
    const y = year + Number(i >= 3)
    const m = (9 + i) % 12 + 1
    function through(offset, completed) {
      const table = tables[i + offset * 8]?.split(/<\/table>/i)[0]
      if (table?.split('<')[0].trim() !== months[i] + ' ' + (y - offset))
        throw Error('Unexpected county calendar')
      const length = new Date(Date.UTC(y - offset, m, 0)).getUTCDate()
      const count = offset === 0 && m === month ? day : length
      return runningTotals(table, count, completed)
    }
    if (i < elapsed) {
      const now = through(0, current.at(-1) ?? 0)
      if (m !== month && monthly[i] !== now.month) throw Error('County monthly totals disagree')
      monthly[i] = now.month
      current.push(...now.series)
    }
    const then = through(1, previousTotal)
    if (previous[i] !== then.month) throw Error('County monthly totals disagree')
    previousTotal = then.series.at(-1)
    // Align February to this winter's calendar without losing leap snow in March.
    const days = new Date(Date.UTC(y, m, 0)).getUTCDate()
    for (let d = 0; d < days; d++) prior.push(then.series[d] ?? previousTotal)
  }
  return { checked, year, monthly, previous, previousToDate: prior[current.length - 1], current, prior }
}

export async function getCountyReport() {
  const response = await fetch('https://www.keweenawcountyonline.org/snowfall-full.php', {
    signal: AbortSignal.timeout(6000),
  })
  if (!response.ok) throw Error('County report unavailable')
  const checked = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Detroit',
  }).format(new Date())
  return parseCounty(await response.text(), checked)
}
