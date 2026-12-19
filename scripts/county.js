// The county publishes two October–May calendars, current season first.
const months = ['October', 'November', 'December', 'January', 'February', 'March', 'April', 'May']

// Read the county's Mo. and Yr. columns. The monthly headline can include
// future-dated snow, and the last column measures ground depth.
function runningTotal(table, day, completed) {
  const rows = table.split(/<\/tr\s*>/i)
  for (const row of rows) {
    const cells = [...row.matchAll(/<td\b[^>]*>\s*([^<]*?)\s*<\/td>/gi)]
      .map((match) => match[1])
    if (Number(cells[0]) !== day) continue
    const [, , month, season] = cells
    if (
      !/^\d+(\.\d+)?$/.test(month) ||
      !/^\d+(\.\d+)?$/.test(season) ||
      Number((completed + Number(month)).toFixed(2)) !== Number(season)
    ) throw Error('County running totals disagree')
    return { month: Number(month), season: Number(season) }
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
  const result = { checked, year, monthly, previous }
  if (month >= 6 && month <= 9) {
    return { ...result, previousToDate: Number(totals[1][1]) }
  }

  const tables = html.split(/<caption\b[^>]*>/i).slice(1)
  const i = elapsed - 1
  function through(values, offset) {
    const y = calendarYear - offset
    const table = tables[i + offset * 8]?.split(/<\/table>/i)[0]
    if (table?.split('<')[0].trim() !== months[i] + ' ' + y)
      throw Error('Unexpected county calendar')
    // February 29 compares to February 28 in the preceding winter.
    const cutoff = Math.min(day, new Date(Date.UTC(y, month, 0)).getUTCDate())
    const completed = values.slice(0, i).reduce((a, b) => a + b, 0)
    return runningTotal(table, cutoff, completed)
  }
  monthly[i] = through(monthly, 0).month
  return { ...result, previousToDate: through(previous, 1).season }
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
