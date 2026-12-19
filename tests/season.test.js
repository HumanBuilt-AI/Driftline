import test from 'node:test'
import assert from 'node:assert/strict'
import { inUpperPeninsula, localDate, seasonWindow, summarizeSeasons } from '../src/season.js'

test('The gauge covers all 15 U.P. counties, including Mackinac Island', () => {
  for (const [lat, lon] of [
    [47.122, -88.569], [47.47, -87.89], [46.544, -87.395], [46.455, -90.17],
    [45.875, -84.732], [45.849, -84.619], [46.497, -84.345], [45.115, -87.614],
    [46.097, -88.334], [45.82, -88.065], [46.876, -89.315], [46.411, -86.647],
    [45.745, -87.064], [46.356, -85.509], [45.957, -86.252], [46.756, -88.454],
  ]) assert.ok(inUpperPeninsula({ lat, lon }), String([lat, lon]))
})

test('Mackinaw City, Ontario, Wisconsin and distant cities use local history', () => {
  for (const [lat, lon] of [
    [45.777, -84.73], [46.524, -84.345], [45.099, -87.63],
    [41.85, -87.65], [-37.814, 144.963],
  ]) assert.equal(inUpperPeninsula({ lat, lon }), false)
})

test('Today follows the chart timezone even across midnight and leap day', () => {
  const now = new Date('2028-03-01T04:30:00Z')
  assert.equal(localDate('America/Detroit', now), '2028-02-29')
  assert.equal(localDate('Australia/Melbourne', now), '2028-03-01')
})

test('The season ends with the last full day in the selected time zone', () => {
  const now = new Date('2026-07-02T03:00:00Z')
  assert.deepEqual(seasonWindow(45, 'America/Chicago', now),
    { start: '2023-07-01', end: '2026-06-30', startMonth: 6, year: 2025 })
  assert.deepEqual(seasonWindow(45, 'Europe/Oslo', now),
    { start: '2024-07-01', end: '2026-07-01', startMonth: 6, year: 2026 })
  assert.deepEqual(seasonWindow(-38, 'Australia/Melbourne', now),
    { start: '2024-01-01', end: '2026-07-01', startMonth: 0, year: 2026 })
})

function archive(range, snowfall) {
  const time = []
  for (let t = Date.parse(range.start); t <= Date.parse(range.end); t += 86400000)
    time.push(new Date(t).toISOString().slice(0, 10))
  return {
    daily_units: { snowfall_sum: 'cm' },
    daily: { time, snowfall_sum: time.map(date => snowfall[date] ?? 0) },
  }
}

test('Season totals include leap day without borrowing March snow from last year', () => {
  const range = seasonWindow(44, 'UTC', new Date('2028-03-01'))
  const data = archive(range, {
    '2025-07-01': 2.54, '2026-06-30': 2.54, '2027-02-28': 5.08,
    '2027-03-01': 2.54, '2027-07-01': 5.08, '2028-02-29': 10.16,
  })
  const result = summarizeSeasons(data, range)
  assert.deepEqual(result.monthly, [2, 0, 0, 0, 0, 0, 0, 4])
  assert.equal(result.previousToDate, 2)
  assert.equal(result.previous[8], 1)
  assert.equal(result.earlier[0], 1)
  assert.equal(result.earlier[11], 1)
})

test('Archive delay moves both cutoffs back and interior gaps never count as zero', () => {
  const range = seasonWindow(-40, 'UTC', new Date('2026-08-20'))
  const data = archive(range, { '2025-08-19': 5.08, '2026-08-18': 2.54 })
  data.daily.snowfall_sum.splice(-1, 1, null)
  const result = summarizeSeasons(data, range)
  assert.equal(result.checked, '2026-08-18')
  assert.equal(result.previousToDate, 0)
  assert.equal(result.prior.at(-1), 2)
  assert.equal(result.prior.length, 365)
  assert.equal(result.monthly[7], 1)
  data.daily.snowfall_sum[30] = null
  assert.throws(() => summarizeSeasons(data, range))
  data.daily.snowfall_sum.fill(null)
  assert.throws(() => summarizeSeasons(data, range))
})

test('Local chart keeps last winter’s leap-day snowfall without moving March dates', () => {
  const range = seasonWindow(48, 'UTC', new Date('2025-03-03'))
  const data = archive(range, {
    '2024-02-28': 2.54, '2024-02-29': 5.08, '2024-03-02': 2.54,
    '2024-07-01': 5.08, '2025-03-01': 2.54,
  })
  const { current, prior, previousToDate } = summarizeSeasons(data, range)
  assert.equal(prior.length, 365)
  assert.ok(current.length < prior.length)
  assert.deepEqual(current.slice(-3), [2, 3, 3])
  assert.deepEqual(prior.slice(current.length - 3, current.length), [1, 3, 4])
  assert.equal(prior[current.length - 1], previousToDate)
})
