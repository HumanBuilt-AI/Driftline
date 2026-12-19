import test from 'node:test'
import assert from 'node:assert/strict'
import { parseCounty } from '../scripts/county.js'

function season(start, amounts, daily = {}) {
  const names = 'October November December January February March April May'.split(' ')
  let total = 0
  const rows = names.map((name, i) => {
    const label = name + ' ' + (i < 3 ? start : start + 1)
    const value = amounts[i] || 0
    const length = new Date(Date.UTC(start, 10 + i, 0)).getUTCDate()
    let month = 0
    const days = Array.from({ length }, (_, j) => {
      const day = j + 1
      month = daily[name] ? daily[name][day] ?? month : value
      return `<tr><td>${day}</td><td>0</td><td>${month}</td><td>${total + month}</td><td>8</td></tr>`
    })
    total += value
    return `<table><caption>${label}</caption>${days.join('')}</table>
      <p>${label} Snowfall Total: <b>${value} inches</b></p>`
  })
  return rows.join('\n') + `<p>Season Total: <b>${total} inches</b></p>`
}

const html = season(2026, [0, 4.25, 13.5], { December: { 19: 10.5, 31: 13.5 } }) +
  season(2025, [0, 31, 75.75], { December: { 19: 36.75, 31: 75.75 } })

test('Both winters use the same day, excluding later entries and ground depth', () => {
  const report = parseCounty(html, '2026-12-19')
  assert.deepEqual(report.monthly, [0, 4.25, 10.5])
  assert.deepEqual(report.previous, [0, 31, 75.75, 0, 0, 0, 0, 0])
  assert.equal(report.previousToDate, 67.75)
  assert.equal(report.current.length, 80)
  assert.equal(report.prior.length, 243)
  assert.equal(report.prior.at(-1), 106.75)
  assert.equal(parseCounty(html, '2026-12-31').previousToDate, 106.75)
})

test('The October season continues into January and closes after May', () => {
  const january = parseCounty(html, '2027-01-01')
  assert.equal(january.year, 2026)
  assert.equal(january.monthly.length, 4)
  assert.equal(january.previousToDate, 106.75)
  const summer = parseCounty(html, '2027-09-30')
  assert.equal(summer.monthly.length, 8)
  assert.equal(summer.previousToDate, 106.75)
  const october = parseCounty(season(2027, []) + season(2026, [4]), '2027-10-01')
  assert.equal(october.year, 2027)
  assert.equal(october.previousToDate, 4)
})

test('Leap day uses the prior February 28, with no snow from March', () => {
  const leap = season(2027, [0, 0, 0, 0, 5], { February: { 28: 4, 29: 5 } }) +
    season(2026, [0, 0, 0, 0, 2, 10], { February: { 28: 2 } })
  const report = parseCounty(leap, '2028-02-29')
  assert.equal(report.monthly.at(-1), 5)
  assert.equal(report.previousToDate, 2)
})

test('Outdated, incomplete, or inconsistent reports never replace the snapshot', () => {
  assert.throws(() => parseCounty(html, '2027-10-01'))
  assert.throws(() => parseCounty(html.replace('November 2026 Snowfall', ''), '2026-12-19'))
  assert.throws(() => parseCounty(html.replace('Season Total: <b>17.75', 'Season Total: <b>18'), '2026-12-19'))
  assert.throws(() => parseCounty(html.replace('67.75', '68'), '2026-12-19'))
  assert.throws(() => parseCounty(html.replace('<td>30</td>', ''), '2026-11-30'))
})

test('Only the current county line ends on the report date, with leap snow carried into March', () => {
  const winters = season(2028, [0, 0, 0, 0, 1, 1]) +
    season(2027, [0, 0, 0, 0, 3, 5], { February: { 28: 1, 29: 3 } })
  const { current, prior } = parseCounty(winters, '2029-03-01')
  assert.equal(current.length, 152)
  assert.deepEqual(current.slice(-2), [1, 2])
  assert.deepEqual(prior.slice(150, 152), [1, 8])
  const first = parseCounty(html, '2026-10-01')
  assert.deepEqual(first.current, [0])
  assert.equal(first.prior.length, 243)
  assert.equal(first.prior.at(-1), 106.75)
})
