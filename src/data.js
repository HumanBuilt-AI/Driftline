import { VectorTile, classifyRings } from '@mapbox/vector-tile'
import { PbfReader } from 'pbf'

export const home = {
  name: 'Houghton',
  region: 'MI',
  lat: 47.12187,
  lon: -88.56901,
}
export const modes = ['Past 24 hours', 'Snow depth', 'Next 24 hours']
const radians = Math.PI / 180
const clamp = (v, min, max) => Math.min(max, Math.max(min, v))
export function layout(site, radius) {
  const cos = Math.cos(site.lat * radians)
  const zoom = clamp(
    Math.round(Math.log2((24901 * cos) / (radius * 1.6))),
    4,
    14,
  )
  const n = 2 ** zoom
  const x = ((site.lon + 180) / 360) * n,
    y = ((1 - Math.asinh(Math.tan(site.lat * radians)) / Math.PI) * n) / 2
  const scale = (radius * n) / (24901 * cos)
  const tiles = []
  for (
    let i = Math.floor(x - 1.87 * scale);
    i <= Math.floor(x + 1.87 * scale);
    i++
  )
    for (
      let j = Math.max(0, Math.floor(y - 1.87 * scale));
      j <= Math.min(n - 1, Math.floor(y + 1.87 * scale));
      j++
    )
      tiles.push({ i, j, key: zoom + '/' + ((i + n) % n) + '/' + j })
  return { n, x, y, scale, tiles }
}
export function coordinates(grid, x, z) {
  const { n, x: u, y: v, scale } = grid
  const lon = ((((u + x * scale) / n) * 360 + 360) % 360) - 180
  const lat =
    Math.atan(Math.sinh(Math.PI * (1 - (2 * (v + z * scale)) / n))) / radians
  return { lat, lon }
}
async function get(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(12000) })
  if (!response.ok) throw new Error('Data unavailable')
  return response
}
export async function geography(grid) {
  const pattern = (
    await (await get('https://tiles.openfreemap.org/planet')).json()
  ).tiles[0]
  const towns = [],
    buildings = []
  const texture = document.createElement('canvas')
  const dim = 2048
  texture.width = texture.height = dim
  const ctx = texture.getContext('2d')
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, dim, dim)
  let loaded = 0
  await Promise.allSettled(
    grid.tiles.map(async ({ i, j, key }) => {
      if (
        Math.hypot(
          Math.max(0, Math.abs(i + 0.5 - grid.x) - 0.5),
          Math.max(0, Math.abs(j + 0.5 - grid.y) - 0.5),
        ) >
        1.6 * grid.scale
      )
        return
      const url = pattern.replace('{z}/{x}/{y}', key)
      const tile = new VectorTile(
        new PbfReader(new Uint8Array(await (await get(url)).arrayBuffer())),
      )
      loaded++
      const scale = dim / (grid.scale * span)
      ctx.save()
      ctx.translate(
        dim / 2 + (i - grid.x) * scale,
        dim / 2 + (j - grid.y) * scale,
      )
      ctx.beginPath()
      ctx.rect(0, 0, scale + 0.5, scale + 0.5)
      ctx.clip()
      for (const layer of ['water', 'waterway', 'transportation', 'building']) {
        const features = tile.layers[layer]
        for (let k = 0; k < (features?.length || 0); k++) {
          const f = features.feature(k),
            p = f.properties
          const factor = scale / f.extent
          if (
            layer === 'transportation' &&
            ['ferry', 'path', 'rail', 'aerialway', 'track', 'transit'].includes(
              p.class,
            )
          )
            continue
          const rings = f.loadGeometry()
          if (layer === 'building') {
            if (p.hide_3d || !p.render_height || grid.n < 16384) continue
            for (const polygon of classifyRings(rings)) {
              const first = polygon[0][0]
              if (
                first.x < 0 ||
                first.x >= f.extent ||
                first.y < 0 ||
                first.y >= f.extent
              )
                continue
              const rings = polygon.map((path) =>
                path.slice(0, -1).map((v) => ({
                  x: (i + v.x / f.extent - grid.x) / grid.scale,
                  z: (j + v.y / f.extent - grid.y) / grid.scale,
                })),
              )
              if (Math.hypot(rings[0][0].x, rings[0][0].z) < 1.23)
                buildings.push({ rings, height: +p.render_height })
            }
            continue
          }
          ctx.beginPath()
          for (const ring of rings) {
            for (let n = 0; n < ring.length; n++) {
              const v = ring[n]
              if (n) ctx.lineTo(v.x * factor, v.y * factor)
              else ctx.moveTo(v.x * factor, v.y * factor)
            }
          }
          if (layer === 'water') {
            ctx.fillStyle = '#f00'
            ctx.fill('evenodd')
            ctx.strokeStyle = '#ff00ff'
            ctx.lineWidth = 2.4
          } else if (layer === 'waterway') {
            ctx.strokeStyle = '#f00'
            ctx.lineWidth = p.class === 'river' ? 3 : 1.2
          } else {
            const main = ['motorway', 'trunk', 'primary', 'secondary'].includes(
              p.class,
            )
            ctx.strokeStyle = main ? '#00ff00' : '#009600'
            ctx.lineWidth = main ? 2.8 : 1.6
          }
          ctx.stroke()
        }
      }
      ctx.restore()
      const data = tile.layers.place
      for (let k = 0; k < (data?.length || 0); k++) {
        const f = data.feature(k),
          p = f.properties
        if (
          ![
            'city',
            'town',
            'village',
            'suburb',
            'neighbourhood',
            'hamlet',
          ].includes(p.class)
        )
          continue
        const pos = f.loadGeometry()[0][0]
        const x = (i + pos.x / f.extent - grid.x) / grid.scale,
          z = (j + pos.y / f.extent - grid.y) / grid.scale
        const d = Math.hypot(x, z)
        if (d > 0.31 && d <= 1 && p.name)
          towns.push({ x, z, name: p['name:en'] || p.name, rank: p.rank || 20 })
      }
    }),
  )
  return { towns, buildings, texture, loaded }
}
export function samples(grid, towns) {
  const points = [{ x: 0, z: 0 }]
  for (let k = 0; k < 16; k++) {
    const a = (k * Math.PI) / 8,
      r = k % 2 ? 0.53 : 0.967
    points.push({ x: r * Math.cos(a), z: r * Math.sin(a) })
  }
  const names = []
  for (const town of towns.sort(
    (a, b) => a.rank - b.rank || a.name.localeCompare(b.name),
  )) {
    if (
      names.every(
        (p) =>
          p.name !== town.name && Math.hypot(town.x - p.x, town.z - p.z) > 0.32,
      )
    )
      names.push(town)
    if (names.length === 6) break
  }
  return [...points, ...names].map((p) => ({
    ...p,
    ...coordinates(grid, p.x, p.z),
  }))
}
const fields = [
  'temperature_2m',
  'apparent_temperature',
  'weather_code',
  'wind_direction_10m',
  'wind_speed_10m',
  'snowfall',
  'cloud_cover',
  'is_day',
]
export function weatherURL(points) {
  const coord = (k) => points.map((p) => p[k].toFixed(3)).join(',')
  return (
    'https://api.open-meteo.com/v1/forecast?' +
    new URLSearchParams({
      latitude: coord('lat'),
      longitude: coord('lon'),
      timezone: 'auto',
      timeformat: 'unixtime',
      past_hours: 24,
      forecast_hours: 25,
      hourly: fields.join(','),
      current:
        'temperature_2m,apparent_temperature,weather_code,wind_direction_10m,wind_speed_10m,wind_gusts_10m,snowfall,snow_depth,cloud_cover,is_day',
      temperature_unit: 'fahrenheit',
      wind_speed_unit: 'mph',
    })
  )
}
export function summarize(row) {
  const { current, hourly } = row
  const idx = hourly.time.findLastIndex((t) => t <= current.time)
  const read = (start) =>
    hourly.snowfall.slice(start, start + 24).map((v, k) => ({
      value: v == null ? null : v / 2.54,
      time: hourly.time[start + k],
      conditions: Object.fromEntries(
        fields.map((key) => [key, hourly[key]?.[start + k] ?? null]),
      ),
    }))
  if (idx < 23 || idx + 24 >= hourly.time.length)
    throw new Error('Incomplete forecast')
  const past = read(idx - 23),
    future = read(idx + 1)
  const sum = (a) =>
    a.every((t) => Number.isFinite(t.value))
      ? a.reduce((total, t) => total + t.value, 0)
      : null
  return {
    current,
    tz: row.timezone,
    past,
    history: cumulative(past),
    future,
    amounts: [
      sum(past),
      current.snow_depth == null ? null : (current.snow_depth * 100) / 2.54,
      sum(future),
    ],
  }
}
// Hourly snowfall is the preceding hour's total. Interpolate only within
// that hour; never convert a missing interval into a dry one.
export function cumulative(hours) {
  const history = [0]
  for (const { value } of hours) {
    const last = history.at(-1)
    history.push(last == null || value == null ? null : last + value)
  }
  return history
}
export function through(history, position) {
  const i = Math.floor(position),
    part = position - i
  if (!part) return history[i]
  if (history[i] == null || history[i + 1] == null) return null
  return history[i] + part * (history[i + 1] - history[i])
}
export async function weather(points) {
  const data = await (await get(weatherURL(points))).json()
  if (data.length !== points.length) throw new Error('Incomplete samples')
  return data.map(summarize)
}
export async function elevation(grid) {
  const data = new Map()
  await Promise.allSettled(
    grid.tiles.map(async ({ i, j, key }) => {
      const tile = await createImageBitmap(
        await (
          await get(
            'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/' +
              key +
              '.png',
          )
        ).blob(),
      )
      const c = document.createElement('canvas')
      c.width = c.height = 256
      const ctx = c.getContext('2d')
      ctx.drawImage(tile, 0, 0)
      tile.close()
      data.set(i + ',' + j, ctx.getImageData(0, 0, 256, 256).data)
    }),
  )
  if (!data.has(Math.floor(grid.x) + ',' + Math.floor(grid.y)))
    throw new Error('No local elevation')
  return heights(grid, (x, y) => {
    const tile = data.get(Math.floor(x / 256) + ',' + Math.floor(y / 256))
    if (!tile) return NaN
    const p = ((x & 255) + (y & 255) * 256) * 4
    return tile[p] * 256 + tile[p + 1] + tile[p + 2] / 256 - 32768
  })
}
export const N = 384,
  span = 3.68
export function heights(grid, pixel) {
  const values = new Float32Array(N * N)
  for (let i = 0; i < values.length; i++) {
    const x =
      (grid.x + grid.scale * span * ((i % N) / (N - 1) - 0.5)) * 256 - 0.5
    const y =
      (grid.y + grid.scale * span * (Math.floor(i / N) / (N - 1) - 0.5)) * 256 -
      0.5
    const a = Math.floor(x),
      b = Math.floor(y),
      dx = x - a,
      dy = y - b
    values[i] =
      (pixel(a, b) * (1 - dx) + pixel(a + 1, b) * dx) * (1 - dy) +
      (pixel(a, b + 1) * (1 - dx) + pixel(a + 1, b + 1) * dx) * dy
  }
  return values
}
export function estimate(points, x, z) {
  let sum = 0,
    weight = 0
  for (const p of points) {
    if (p.value == null) continue
    const d = (p.x - x) ** 2 + (p.z - z) ** 2
    if (d < 1e-8) return p.value
    const w = 1 / (d * d ** 0.36)
    sum += p.value * w
    weight += w
  }
  return weight ? sum / weight : null
}
export async function search(query) {
  const url =
    'https://geocoding-api.open-meteo.com/v1/search?' +
    new URLSearchParams({ name: query, count: 8, language: 'en' })
  const data = await (await get(url)).json()
  return (data.results || [])
    .filter((r) => Math.abs(r.latitude) < 85)
    .map((r) => ({
      name: r.name,
      region: [r.admin1, r.country_code].filter(Boolean).join(', '),
      lat: r.latitude,
      lon: r.longitude,
    }))
}
