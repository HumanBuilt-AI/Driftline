// Rebuild the fixed baseline offline from saved county pages or directly from
// the county's two-season comparison form. This never runs on a user request.
import { readFile, writeFile } from 'node:fs/promises'

const first = 2006
const end = 2026
const sums = {}
const archive = process.argv[2]

async function loadPair(year) {
  if (archive) return readFile(archive + '/' + year + '.html', 'utf8')
  const response = await fetch('https://www.keweenawcountyonline.org/snowfall-full.php', {
    method: 'POST',
    body: new URLSearchParams({ pyear: year, cyear: year + 1, Submit1: 'Display' }),
    signal: AbortSignal.timeout(20000),
  })
  if (!response.ok) throw Error('County archive unavailable for ' + year)
  return response.text()
}

function hundredths(value) {
  if (!/^\d+(\.\d{1,2})?$/.test(value)) throw Error('Invalid county amount: ' + value)
  return Math.round(Number(value) * 100)
}

function addWinter(tables, year, final) {
  let season = 0
  for (let i = 0; i < 8; i++) {
    const date = new Date(Date.UTC(year, 9 + i, 1))
    const label = date.toLocaleDateString('en-US', {
      month: 'long', year: 'numeric', timeZone: 'UTC',
    })
    const table = tables[i].split(/<\/table>/i)[0]
    if (table.split('<')[0].trim() !== label) throw Error('Expected ' + label)
    const month = date.toISOString().slice(5, 7)
    const length = new Date(Date.UTC(year, 10 + i, 0)).getUTCDate()
    const values = []
    let monthly = 0
    for (const row of table.split(/<\/tr\s*>/i)) {
      const cells = [...row.matchAll(/<td\b[^>]*>\s*([^<]*?)\s*<\/td>/gi)]
        .map((match) => match[1])
      if (!cells.length || cells[0] === '-') continue
      const [day, snow, monthTotal, seasonTotal] = cells
      const fresh = hundredths(snow)
      monthly += fresh
      season += fresh
      if (Number(day) !== values.length + 1 ||
          monthly !== hundredths(monthTotal) || season !== hundredths(seasonTotal))
        throw Error('Inconsistent county data on ' + label + ' day ' + day)
      values.push(season)
    }
    if (values.length !== length) throw Error('Incomplete month: ' + label)
    // For a leap-day comparison, use Feb 28 in non-leap years.
    if (month === '02' && length === 28) values.push(season)
    sums[month] ??= Array(values.length).fill(0)
    values.forEach((value, i) => { sums[month][i] += value })
  }
  if (season !== hundredths(final)) throw Error('Season total mismatch for ' + year)
}

for (let year = first; year < end; year += 2) {
  const html = await loadPair(year)
  const tables = html.split(/<caption\b[^>]*>/i).slice(1)
  const totals = [...html.matchAll(/Season Total:\s*<b>([\d.]+) inches/gi)]
  if (tables.length !== 16 || totals.length !== 2) throw Error('Missing seasons for ' + year)
  addWinter(tables, year, totals[0][1])
  addWinter(tables.slice(8), year + 1, totals[1][1])
}

const daily = {}
for (const [month, values] of Object.entries(sums))
  daily[month] = values.map((sum) => sum / (100 * (end - first)))
await writeFile(new URL('../src/keweenaw-average.json', import.meta.url),
  JSON.stringify({ first, end, daily }, null, 2) + '\n')
