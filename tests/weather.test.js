import test from 'node:test'
import assert from 'node:assert/strict'
import {
  summarize,
  layout,
  coordinates,
  home,
  samples,
  estimate,
  weatherURL,
} from '../src/data.js'

test('The two totals share a boundary but no hourly intervals', () => {
  const row = {
    current: { time: 24 * 3600 + 900, snow_depth: 0.254 },
    hourly: {
      time: Array.from({ length: 49 }, (_, i) => i * 3600),
      snowfall: Array.from({ length: 49 }, (_, i) =>
        i === 0 ? 100 : i <= 24 ? 2.54 : 5.08,
      ),
    },
  }
  const r = summarize(row)
  assert.deepEqual(r.amounts, [24, 10, 48])
  assert.equal(r.past.at(-1).time + 3600, r.future[0].time)
  row.hourly.snowfall[1] = null
  row.current.snow_depth = null
  assert.deepEqual(summarize(row).amounts, [null, null, 48])
})
test('Samples are centered, bounded and use the same coordinate ordering as the API', () => {
  for (const site of [
    home,
    { lat: 32, lon: 179.999 },
    { lat: -33, lon: -179.99 },
  ]) {
    for (const r of [0.5, 2, 5, 10, 20]) {
      const grid = layout(site, r),
        center = coordinates(grid, 0, 0)
      assert.ok(
        Math.abs(center.lat - site.lat) < 0.00001 &&
          Math.abs(center.lon - site.lon) < 0.00001,
      )
      const points = samples(grid, [])
      assert.ok(
        points.every(
          (p) => Math.hypot(p.x, p.z) <= 1 && p.lon >= -180 && p.lon <= 180,
        ),
      )
      const q = new URL(weatherURL(points)).searchParams
      assert.equal(q.get('latitude').split(',').length, points.length)
      assert.equal(q.get('longitude').split(',')[0], site.lon.toFixed(3))
    }
  }
})
test('Probe interpolation respects exact readings and ignores missing measurements', () => {
  const pts = [
    { x: 0, z: 0, value: 1 },
    { x: 1, z: 0, value: 3 },
    { x: 0.5, z: 0, value: null },
  ]
  assert.equal(estimate(pts, 0, 0), 1)
  assert.equal(estimate(pts, 0.5, 0), 2)
  assert.equal(estimate([], 0, 0), null)
})

import { through, cumulative } from '../src/data.js'
test('Replay covers the full window in either direction and stops at missing hours', () => {
  const data = Array.from({ length: 24 }, (_, i) => ({
    value: i === 19 ? 0.5 : i === 23 ? 1 : 0,
  }))
  const h = cumulative(data)
  assert.equal(h.length, 25)
  assert.deepEqual(
    [0, 19, 19.5, 20, 23, 23.75, 24, 19.5, 0].map((t) => through(h, t)),
    [0, 0, 0.25, 0.5, 0.5, 1.25, 1.5, 0.25, 0],
  )
  data[22].value = null
  const missing = cumulative(data)
  assert.equal(through(missing, 22), 0.5)
  assert.equal(through(missing, 22.5), null)
  assert.equal(through(missing, 24), null)
})
test('Replay weather follows the hourly local data instead of the current observation', () => {
  const row = summarize({
    current: { time: 24 * 3600, temperature_2m: 43 },
    hourly: {
      time: Array.from({ length: 49 }, (_, i) => i * 3600),
      snowfall: Array(49).fill(0.254),
      temperature_2m: Array.from({ length: 49 }, (_, i) => i),
    },
  })
  assert.equal(row.past[0].conditions.temperature_2m, 1)
  assert.equal(row.past[23].conditions.temperature_2m, 24)
  assert.equal(through(row.history, 24), row.amounts[0])
})
