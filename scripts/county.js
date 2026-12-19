// The county publishes the two seasons in order, with zeroes even for future months.
const months = ['October', 'November', 'December', 'January', 'February', 'March', 'April', 'May']

export function parseCounty(html, checked) {
  const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
  const rows = [...text.matchAll(/(\w+) (\d{4}) Snowfall Total: ([\d.]+) inches/g)]
  const totals = [...text.matchAll(/Season Total: ([\d.]+) inches/g)]
  const [calendarYear, month] = checked.split('-').map(Number)
  const year = month >= 10 ? calendarYear : calendarYear - 1
  const elapsed = Math.min(8, month >= 10 ? month - 9 : month + 3)
  if (rows.length !== 16 || totals.length !== 2) throw Error('Missing county data')

  function season(index, count) {
    const values = months.map((name, i) => {
      const [, label, y, value] = rows[index * 8 + i]
      if (label !== name || Number(y) !== year - index + Number(i >= 3))
        throw Error('Unexpected county season')
      return Number(value)
    }).slice(0, count)
    const sum = values.reduce((a, b) => a + b, 0)
    if (Number(sum.toFixed(2)) !== Number(totals[index][1]) || !Number.isFinite(sum))
      throw Error('County totals disagree')
    return values
  }
  return { checked, year, monthly: season(0, elapsed), previous: season(1, 8) }
}

export async function getCountyReport() {
  const response = await fetch('https://www.keweenawcountyonline.org/snowfall2.php', {
    signal: AbortSignal.timeout(6000),
  })
  if (!response.ok) throw Error('County report unavailable')
  const checked = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Detroit',
  }).format(new Date())
  return parseCounty(await response.text(), checked)
}
