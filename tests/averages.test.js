import test from 'node:test'
import assert from 'node:assert/strict'
import { seasonDates } from '../src/season.js'
import { averageSeries, countyAverage } from '../src/averages.js'

const averageThrough = (data, report) => averageSeries(data, report)[seasonDates(report).indexOf(report.checked)]

function history(start, end, amounts) {
  const time = []
  for (let t = Date.parse(start); t <= Date.parse(end); t += 86400000)
    time.push(new Date(t).toISOString().slice(0, 10))
  return {
    daily_units: { snowfall_sum: 'cm' },
    daily: { time, snowfall_sum: time.map((date) => amounts[date] ?? 0) },
  }
}

test('County comparison uses the same date in all 20 winters', () => {
  // County running totals on Dec 19, from 2006 through 2025.
  const values = [39.1, 90.4, 83.7, 64.8, 44, 42.5, 36, 110, 82, 29,
    82, 93, 73, 118.4, 34.3, 72, 66.5, 26, 72.75, 67.75]
  const mean = values.reduce((a, b) => a + Math.round(b * 100), 0) / 2000
  assert.equal(countyAverage('2026-12-19'), mean)
  assert.equal(countyAverage('2027-09-30'), countyAverage('2027-05-31'))
  assert.equal(countyAverage('2027-10-01'), 0.075)
  assert.equal(countyAverage('2028-02-29'), 217.3275)
})

test('Northern average includes July and leap day, excluding later dates', () => {
  const report = { year: 2027, startMonth: 6, checked: '2028-02-29' }
  const data = history('2007-07-01', '2027-06-30', {
    '2007-07-01': 25.4, '2008-02-29': 12.7, '2008-03-01': 50,
    '2014-06-30': 30, '2027-02-28': 12.7,
  })
  assert.equal(averageSeries(data, report).length, 366)
  assert.ok(Math.abs(averageSeries(data, report).at(-1) - (1 + 80 / 20 / 2.54)) < 1e-10)
  assert.ok(Math.abs(averageThrough(data, report) - 1) < 1e-10)
  assert.ok(Math.abs(averageThrough(data, { ...report, checked: '2028-02-28' }) - 0.75) < 1e-10)
})

test('Southern comparison starts in January and accepts real zeroes only', () => {
  const report = { year: 2026, startMonth: 0, checked: '2026-08-01' }
  const data = history('2006-01-01', '2025-12-31', {
    '2006-08-02': 10, '2015-12-01': 20,
  })
  assert.equal(averageThrough(data, report), 0)
  assert.ok(Math.abs(averageSeries(data, report).at(-1) - 30 / 20 / 2.54) < 1e-10)
  data.daily.snowfall_sum[0] = 50.8
  assert.equal(averageThrough(data, report), 1)
  data.daily.snowfall_sum[0] = null
  assert.throws(() => averageThrough(data, report), /Incomplete/)
  data.daily.snowfall_sum[0] = 0
  data.daily.time.pop()
  assert.throws(() => averageThrough(data, report), /Incomplete/)
})

test('The average line includes each winter’s leap-day snowfall starting in March', () => {
  const report = { year: 2026, startMonth: 0, checked: '2026-03-02' }
  const data = history('2006-01-01', '2025-12-31', {
    '2006-01-01': 50.8, '2008-02-29': 50.8, '2025-03-02': 50.8,
  })
  const values = averageSeries(data, report)
  assert.equal(values.length, 365)
  assert.deepEqual(values.slice(58, 61).map(v => Math.round(v)), [1, 2, 3])
})

test('County dates use the October start and stop at May even in summer', () => {
  const dates = seasonDates({ year: 2027, checked: '2028-09-01' })
  assert.equal(dates[0], '2027-10-01')
  assert.ok(dates.includes('2028-02-29'))
  assert.equal(dates.at(-1), '2028-05-31')
})
