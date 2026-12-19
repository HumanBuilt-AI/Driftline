import test from 'node:test'
import assert from 'node:assert/strict'
import { parseCounty } from '../scripts/county.js'

function season(start, amounts) {
  const names = 'October November December January February March April May'.split(' ')
  const rows = names.map((name, i) =>
    `<p>${name} ${i < 3 ? start : start + 1} Snowfall Total: <b>${amounts[i] || 0} inches</b></p>`,
  )
  const total = amounts.reduce((a, b) => a + b, 0)
  return rows.join('\n') + `<p>Season Total: <b>${total} inches</b></p>`
}

const html = season(2026, [0, 4.25, 13.5]) + season(2025, [2, 3, 4])

test('County totals preserve fractional inches and omit future months', () => {
  const report = parseCounty(html, '2026-12-19')
  assert.deepEqual(report.monthly, [0, 4.25, 13.5])
  assert.deepEqual(report.previous, [2, 3, 4, 0, 0, 0, 0, 0])
  assert.equal(parseCounty(html, '2027-01-01').monthly.length, 4)
  assert.equal(parseCounty(html, '2027-09-30').monthly.length, 8)
  assert.equal(parseCounty(season(2027, []) + season(2026, [4]), '2027-10-01').year, 2027)
})

test('Outdated, incomplete, or inconsistent reports never replace the snapshot', () => {
  assert.throws(() => parseCounty(html, '2027-10-01'))
  assert.throws(() => parseCounty(html.replace('November', ''), '2026-12-19'))
  assert.throws(() => parseCounty(html.replace('17.75', '18'), '2026-12-19'))
  assert.throws(() => parseCounty(html, '2026-11-30'))
})
