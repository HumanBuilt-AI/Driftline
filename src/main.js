import { mountSnowCap } from './snow-cap.js'
import '@fontsource-variable/dm-sans/standard.css'
import './style.css'
import {
  createIcons,
  createElement,
  Navigation,
  ChevronDown,
  ChevronRight,
  Ruler,
  SlidersHorizontal,
  Clock3,
  Scan,
  Play,
  Plus,
  Minus,
  Info,
  X,
  LocateFixed,
  ArrowUpRight,
  Building2,
  Cloud,
  CloudSnow,
  CloudRain,
  Sun,
  Moon,
  Vibrate,
  CloudSun,
  CloudMoon,
  Snowflake,
  CloudFog,
  CloudLightning,
} from 'lucide'
import {
  home,
  layout,
  geography,
  elevation,
  weather,
  samples,
  search,
  summarize,
  through,
  modes,
} from './data.js'
import { createTerrain } from './terrain.js'
import { sky } from './sky.js'
import { animateWeatherIcon, counter, createThreads } from './motion.js'
import { replayControls } from './replay.js'
import { openGauge } from './gauge.js'
import { inUpperPeninsula } from './season.js'
import { requestGlobeMotion } from './globe-motion.js'
import { globeView } from './globe-view.js'
import './globe.css'

createIcons({
  icons: {
    Navigation,
    Vibrate,
    Snowflake,
    ChevronDown,
    ChevronRight,
    Ruler,
    SlidersHorizontal,
    Clock3,
    Scan,
    Play,
    Plus,
    Minus,
    Info,
    X,
    LocateFixed,
    ArrowUpRight,
    Building2,
  },
})
const el = (id) => document.getElementById(id)
const threads = createThreads(el('threads'))
const replay = replayControls(seek, update)
const map = createTerrain(el('terrain'), (i, point) => {
  if (point) {
    const { x, z } = point
    model.probe = {
      x,
      z,
      name:
        miles(radius * Math.hypot(x, z), 1) +
        ' ' +
        dir((Math.atan2(x, -z) * 180) / Math.PI),
    }
  } else {
    chosen = i
    model.probe = null
    readout()
  }
  map.updateSnow(model)
  map.select(chosen)
})
let site = home,
  radius = 10,
  mode = 0,
  chosen = 0,
  forecast = false,
  model,
  request = 0,
  geoRequest = 0
let areaRadius = 10
let metric = localStorage.getItem('units') === 'metric'
el('units').value = metric ? 'metric' : 'us'
el('motion').checked = localStorage.getItem('motion')
  ? localStorage.getItem('motion') === 'true'
  : !matchMedia('(prefers-reduced-motion: reduce)').matches
const fmt = (n, digits = 1) =>
  n == null
    ? '—'
    : (n * (metric ? 2.54 : 1)).toFixed(digits) + (metric ? ' cm' : '″')
const miles = (n, d = 0) =>
  metric
    ? (n * 1.609).toFixed(n < 1 ? 1 : d) + ' km'
    : n.toFixed(n < 1 ? 1 : d) + ' mi'
const temp = (v) =>
  v == null
    ? '—'
    : Math.round(metric ? ((v - 32) * 5) / 9 : v) + '°' + (metric ? 'C' : 'F')
const dir = (v) =>
  ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(v / 45 + 8) % 8]
const clock = (time, tz, short = false) =>
  new Date(time * 1000).toLocaleTimeString('en-US', {
    timeZone: tz,
    hour: 'numeric',
    minute: short ? undefined : '2-digit',
  })
const siteName = () => [site.name, site.region].filter(Boolean).join(', ')
function label(i) {
  if (i === 0) return site.name
  const p = model.points[i]
  return (
    p.name ||
    miles(radius * Math.hypot(p.x, p.z), radius <= 2 ? 1 : 0) +
      ' ' +
      dir((Math.atan2(p.x, -p.z) * 180) / Math.PI)
  )
}
function status(text, ok = false) {
  el('status').textContent = text
  el('sync').classList.toggle('fresh', ok)
}
async function snapshot() {
  const [f, b] = await Promise.all([
    fetch('/houghton.json').then((r) => r.json()),
    fetch('/houghton.bin').then((r) => r.arrayBuffer()),
  ])
  return {
    field: Float32Array.from(new Int16Array(b), (v) => v / 10),
    points: f.points,
    rows: f.forecast.map(summarize),
    sample: true,
  }
}
function display(data, location, distance, layers) {
  if (distance === 0.5) data.layers = layers
  el('features').textContent = 'Loading geographic details…'
  layers.then((result) => {
    if (model !== data) return
    if (!map.hasWebGL) {
      el('features').textContent =
        'WebGL is unavailable. This simplified view shows terrain without roads or buildings.'
      return
    }
    if (result?.loaded) {
      map.applyMap(result, distance)
      el('features').textContent = result.buildings.length
        ? 'The 3D view uses mapped building footprints with approximate heights.'
        : 'Roads and water follow OpenStreetMap. Choose the smallest radius for 3D buildings where footprints and heights are available.'
    } else el('features').textContent = 'Road and water layers are unavailable.'
  })
  replay.exit()
  site = location
  radius = distance
  if (radius !== 0.5) areaRadius = radius
  el('neighborhood').setAttribute('aria-pressed', radius === 0.5)
  el('neighborhood').title =
    radius === 0.5 ? 'Back to area view' : '3D neighborhood'
  model = data
  chosen = 0
  el('location').textContent = siteName()
  el('gaugeButton').textContent = inUpperPeninsula(site)
    ? 'Keweenaw Snow Gauge'
    : 'Season Tracker'
  el('openGauge').hidden = false
  if (el('gauge').open) el('gauge').close()
  el('radius').value = radius
  el('coordinates').textContent =
    Math.abs(site.lat).toFixed(3) +
    '° ' +
    (site.lat < 0 ? 'S' : 'N') +
    '   ' +
    Math.abs(site.lon).toFixed(3) +
    '° ' +
    (site.lon < 0 ? 'W' : 'E')
  map.updateTerrain(data)
  update()
  map.select(0)
  map.reset()
}
async function load(location, distance) {
  replay.pause()
  el('openGauge').hidden = location !== site
  const seq = ++request
  const grid = layout(location, distance)
  status('Updating…')
  try {
    const layers = geography(grid).catch(() => null)
    const field =
      location === home && distance === 10
        ? snapshot().then((d) => d.field)
        : elevation(grid)
    const queried =
      location === home && distance === 10
        ? snapshot().then((d) => d.points)
        : Promise.race([
            layers.then((l) => l?.towns || []),
            new Promise((r) => setTimeout(() => r([]), 3500)),
          ]).then((towns) => samples(grid, towns))
    const [heights, points, rows] = await Promise.all([
      field,
      queried,
      queried.then(weather),
    ])
    if (seq !== request) return
    display({ field: heights, points, rows }, location, distance, layers)
    if (location.gps) localStorage.removeItem('place')
    else localStorage.setItem('place', JSON.stringify(location))
  } catch {
    if (seq !== request) return
    if (!model)
      display(
        await snapshot(),
        home,
        10,
        geography(layout(home, 10)).catch(() => null),
      )
    el('radius').value = radius
    el('openGauge').hidden = false
    status(
      location === site && distance === radius
        ? 'Offline · retry'
        : 'Unable to load · retry',
    )
    el('sync').onclick = () => load(location, distance)
    return
  }
  el('sync').onclick = refresh
}
async function refresh() {
  if (!model) return
  const seq = ++request
  status('Updating…')
  try {
    const rows = await weather(model.points)
    if (seq !== request) return
    replay.exit()
    model.rows = rows
    model.sample = false
    update()
  } catch {
    if (seq === request)
      status(model.sample ? 'Sample · offline · retry' : 'Offline · retry')
  }
}
function update() {
  if (!model) return
  const { points, rows, sample } = model
  points.forEach((p, i) => (p.value = rows[i].amounts[mode]))
  const values = points.map((p) => p.value).filter(Number.isFinite)
  const low = 0
  const high = Math.max(low + 0.2, Math.ceil(Math.max(...values) * 10) / 10)
  Object.assign(model, {
    low,
    high,
    label,
    format: fmt,
    day: rows[0].current.is_day,
  })
  const now = rows[0].current.time
  const stale = Math.abs(Date.now() / 1000 - now) > 3600
  const date = new Date(now * 1000).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: rows[0].tz,
  })
  status(
    sample
      ? 'Sample · ' + date
      : stale
        ? 'Stale · ' + date
        : 'Updated ' + clock(now, rows[0].tz),
    !sample && !stale,
  )
  const same = values.length && new Set(values.map((v) => fmt(v))).size === 1
  el('model').textContent = sample
    ? 'Sample · ' + date
    : !values.length
      ? 'Snow data unavailable'
      : same
        ? 'Uniform model estimate'
        : 'Model estimates'
  el('about').setAttribute(
    'aria-label',
    el('model').textContent + ' · How the map works',
  )
  el('about').classList.toggle('uniform', Boolean(same))
  el('sampleCount').textContent =
    'The map blends ' +
    values.length +
    ' Open-Meteo estimates. Nearby places can share a model grid cell. Local drifts and street-level differences may be missed.'
  el('low').textContent = fmt(low)
  el('high').textContent = fmt(high)
  if (model.probe) {
    const { x, z } = model.probe
    model.probe.name =
      miles(radius * Math.hypot(x, z), 1) +
      ' ' +
      dir((Math.atan2(x, -z) * 180) / Math.PI)
  }
  el('range').textContent =
    replay.position === null ? modes[mode] : 'Snow replay'
  el('radiusText').textContent = miles(radius) + ' radius'
  for (const o of el('radius').options)
    o.textContent =
      miles(Number(o.value)) + (o.value === '0.5' ? ' · 3D buildings' : '')
  if (replay.position !== null) {
    applyTime(replay.position)
    model.day =
      model.rows[chosen].past[Math.max(0, Math.ceil(replay.position) - 1)]
        .conditions.is_day ?? true
  }
  map.updateSnow(model)
  readout()
}
function applyTime(hour) {
  model.points.forEach(
    (point, i) => (point.value = through(model.rows[i].history, hour)),
  )
}
function seek(hour, entering) {
  if (entering && mode !== 0) {
    mode = 0
    el('period').selectedIndex = 0
    update()
  }
  if (entering) el('range').textContent = 'Snow replay'
  applyTime(hour)
  const row = model.rows[chosen]
  renderAmount()
  renderConditions(row)
  map.replayFrame()
  return { start: row.past[0].time - 3600, tz: row.tz }
}
function renderAmount() {
  const v = model.points[chosen].value
  const replaying = replay.position !== null
  el('extra').hidden = replaying
  el('historyStats').hidden = !replaying
  if (replaying) {
    const row = model.rows[chosen]
    const i = Math.max(0, Math.ceil(replay.position) - 1)
    el('hourTotal').textContent = fmt(row.past[i].value, 2)
    el('fullTotal').textContent = fmt(row.amounts[0])
  }
  el('amount').className =
    (metric ? 'metric ' : '') + (v * (metric ? 2.54 : 1) >= 9.95 ? 'wide' : '')
  el('amount').innerHTML =
    v == null
      ? '—'
      : (v * (metric ? 2.54 : 1)).toFixed(1) +
        '<sup>' +
        (metric ? 'cm' : '″') +
        '</sup>'
  el('metric').textContent = replaying
    ? 'Snow so far'
    : ['Snowfall', 'On the ground', 'Snow forecast'][mode]
  el('focus').hidden = !chosen
  const homeValue = model.points[0].value
  const delta = v == null || homeValue == null ? null : v - homeValue
  const comparison =
    delta == null
      ? ''
      : Math.abs(delta) < 0.005
        ? ' · same as center'
        : ' · ' + (delta > 0 ? '+' : '−') + fmt(Math.abs(delta), 2)
  el('focus').textContent = label(chosen) + comparison + ' ×'
}
function readout() {
  const row = model.rows[chosen]
  renderAmount()
  el('extra').replaceChildren()
  for (const i of [0, 1, 2].filter((i) => i !== mode)) {
    const button = document.createElement('button')
    button.innerHTML =
      '<span>' +
      ['Past 24h', 'On ground', 'Next 24h'][i] +
      '</span><b>' +
      fmt(row.amounts[i]) +
      '</b>'
    button.onclick = () => setMode(i)
    el('extra').append(button)
  }
  renderConditions(row)
  renderChart()
}
function setMode(i) {
  replay.exit()
  mode = i
  el('period').selectedIndex = i
  forecast = i === 2
  update()
}
let displayedWeather, previousBearing
function renderConditions(row, force = false) {
  const pos = replay.position
  const index = Math.max(0, Math.ceil(pos) - 1)
  const slot = pos === null ? null : row.past[index]
  const c = slot ? slot.conditions : row.current
  const hourly = slot && c.temperature_2m != null
  if (!force && displayedWeather === c) return
  el('conditionsTitle').textContent = slot
    ? 'Hourly conditions'
    : 'Current conditions'
  displayedWeather = c
  const animate = el('motion').checked
  model.day = c.is_day ?? true
  if (slot && !hourly) {
    el('conditionsTitle').textContent = 'Hourly snowfall'
    counter(el('temp'), fmt(slot.value, 2), animate)
    el('condition').textContent =
      slot.value == null
        ? 'Unavailable'
        : slot.value > 0
          ? 'Snow'
          : 'No snowfall'
    el('feels').textContent = 'Sample data'
    el('weatherIcon').replaceChildren()
    document.querySelector('.dial').hidden = true
    threads(c, false)
    sky(
      {
        ...c,
        is_day: true,
        cloud_cover: 0,
        wind_direction_10m: 0,
        wind_speed_10m: 0,
      },
      animate,
    )
    return
  }
  document.querySelector('.dial').hidden = false
  threads(c, animate)
  renderWeather(c, animate)
}
function renderWeather(c, animate) {
  const code = c.weather_code
  const [description, icon] =
    code == null
      ? ['Unavailable', Cloud]
      : code >= 95
        ? ['Thunderstorms', CloudLightning]
        : [71, 73, 75, 77, 85, 86].includes(code) || c.snowfall > 0
          ? [
              code === 75 || code === 86
                ? 'Heavy snow'
                : code === 71
                  ? 'Light snow'
                  : 'Snow',
              CloudSnow,
            ]
          : code >= 51
            ? [code < 60 ? 'Drizzle' : 'Rain', CloudRain]
            : code >= 45
              ? ['Fog', CloudFog]
              : code === 3
                ? ['Overcast', Cloud]
                : code === 2
                  ? ['Partly cloudy', c.is_day ? CloudSun : CloudMoon]
                  : [
                      code === 0 ? 'Clear' : 'Mostly clear',
                      c.is_day ? Sun : Moon,
                    ]
  counter(el('temp'), temp(c.temperature_2m), animate)
  el('feels').textContent = 'Feels like ' + temp(c.apparent_temperature)
  el('condition').textContent = description
  const symbol = createElement(icon)
  symbol.setAttribute('aria-hidden', 'true')
  el('weatherIcon').replaceChildren(symbol)
  if (animate && code != null) animateWeatherIcon(symbol, icon)
  const bearing = c.wind_direction_10m
  if (!el('dial').childElementCount)
    el('dial').innerHTML =
      Array.from(
        { length: 72 },
        (_, i) =>
          '<path transform="rotate(' +
          i * 5 +
          ')" d="M0 -57V-' +
          (i % 3 ? 53 : 48) +
          '" stroke="' +
          (i % 3 ? '#65748b' : '#cdd7ee') +
          '"/>',
      ).join('') +
      '<g id="windNeedle"><path fill="#83deff" d="M0 -60L-5 -48H5Z"/><path stroke="#83deff" stroke-width="2" d="M0 -53V-35"/></g>'
  const needle = el('windNeedle')
  needle.style.visibility = bearing == null ? 'hidden' : 'visible'
  if (bearing != null) {
    previousBearing =
      previousBearing == null
        ? bearing
        : previousBearing +
          ((((bearing - previousBearing) % 360) + 540) % 360) -
          180
    needle.style.transition = animate
      ? 'transform .54s cubic-bezier(.2,.7,.3,1)'
      : 'none'
    needle.style.transform = 'rotate(' + previousBearing + 'deg)'
  }
  el('bearing').textContent = 'Wind ' + (bearing == null ? '' : dir(bearing))
  counter(
    el('speed'),
    c.wind_speed_10m == null
      ? '—'
      : Math.round(c.wind_speed_10m * (metric ? 1.609 : 1)),
    animate,
  )
  el('windUnits').textContent = metric ? 'km/h' : 'mph'
  sky(c, animate)
}
function renderChart() {
  if (!model) return
  el('past').setAttribute('aria-pressed', !forecast)
  el('next').setAttribute('aria-pressed', forecast)
  const row = model.rows[chosen],
    data = forecast ? row.future : row.past
  replay.configure(model.rows, forecast)
  const chart = el('chart')
  chart.replaceChildren()
  const top = Math.max(
    0.1,
    Math.ceil(Math.max(...data.map((t) => t.value)) * 20) / 20,
  )
  data.forEach(({ time, value }) => {
    const b = document.createElement('button')
    const hour = clock(time, row.tz, true)
    b.setAttribute('aria-label', hour + ' · ' + fmt(value, 2))
    b.style.setProperty(
      '--value',
      value == null ? '0%' : (value / top) * 100 + '%',
    )
    b.className = value == null ? 'missing' : value === 0 ? 'dry' : ''
    b.innerHTML =
      '<div></div><span>' +
      hour +
      '</span><output aria-hidden="true">' +
      hour +
      ' · <b>' +
      fmt(value, 2) +
      '</b></output>'
    if (!forecast) b.tabIndex = -1
    b.onclick = () => b.focus()
    chart.append(b)
  })
  if (data.every((t) => t.value === 0)) {
    const empty = document.createElement('small')
    empty.textContent = forecast
      ? 'No snow expected'
      : 'No snowfall in the past 24 hours'
    chart.append(empty)
  }
}
el('past').onclick = () => {
  forecast = false
  renderChart()
}
el('next').onclick = () => {
  forecast = true
  renderChart()
}
el('period').onchange = (e) => setMode(e.target.selectedIndex)
el('neighborhood').onclick = () => load(site, radius === 0.5 ? areaRadius : 0.5)
el('radius').onchange = (e) => load(site, Number(e.target.value))
el('focus').onclick = () => {
  chosen = 0
  model.probe = null
  map.updateSnow(model)
  map.select(0)
  readout()
}
el('reset').onclick = map.reset
el('plus').onclick = () => map.magnify(0.17)
el('minus').onclick = () => map.magnify(-0.17)
el('units').onchange = (e) => {
  metric = e.target.value === 'metric'
  localStorage.setItem('units', e.target.value)
  displayedWeather = null
  update()
}
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
let removeSnowCap
function updateSnowCap() {
  removeSnowCap?.()
  removeSnowCap = mountSnowCap(el('place'), !el('motion').checked || reducedMotion.matches)
}
updateSnowCap()
reducedMotion.addEventListener('change', updateSnowCap)
el('motion').onchange = (e) => {
  updateSnowCap()
  localStorage.setItem('motion', e.target.checked)
  if (model) renderConditions(model.rows[chosen], true)
}
el('settings').onclick = () => el('preferences').showModal()
const globe = el('globe')
let globeSession
async function showGlobe({ retry = false, permission } = {}) {
  replay.pause()
  globeSession?.abort()
  globeSession = new AbortController()
  const { signal } = globeSession
  const view = globeView(site)
  const { name } = view
  const status = el('globeStatus')
  const shake = el('shake')
  const phoneMotion = el('phoneMotion')
  shake.hidden = true
  phoneMotion.hidden = true
  el('globeTitle').textContent = name + ' snow globe'
  if (!globe.open) globe.showModal()
  if (!map.hasWebGL) {
    status.textContent = 'This snow globe needs WebGL 2.'
    return
  }
  status.textContent = 'Building ' + name + '…'
  try {
    const grid = layout(view.center, view.radius)
    const nearby = !retry && view.center === site && radius === view.radius && model?.layers
    const [{ mountGlobe }, field, layers] = await Promise.all([
      import('./globe.js'),
      nearby ? model.field : elevation(grid),
      nearby || geography(grid),
    ])
    if (signal.aborted) return
    if (!layers?.loaded) throw Error('Neighborhood unavailable')
    const hint = (text) => {
      status.textContent = (layers.buildings.length ? '' : 'Terrain only · ') + text
    }
    hint('Drag to rotate · Tap to shake')
    mountGlobe(el('globeStage'), {
      field, layers, name, view, signal, shake, phoneMotion, hint, permission,
      motion: el('motion').checked,
    })
    shake.hidden = false
  } catch (error) {
    if (signal.aborted) return
    console.warn('Snow globe unavailable', error)
    status.textContent = 'Couldn’t load the neighborhood. Check your connection.'
    const button = document.createElement('button')
    button.textContent = 'Try again'
    button.onclick = () => showGlobe({ retry: true, permission })
    status.append(' ', button)
  }
}
el('openGlobe').onclick = () => showGlobe()
el('globeButton').onclick = () => {
  const permission = map.hasWebGL && el('motion').checked ? requestGlobeMotion() : undefined
  showGlobe({ permission })
}
el('globeSetting').onclick = () => {
  el('preferences').close()
  showGlobe()
}
globe.onclose = () => {
  if (globe.open) return
  globeSession?.abort()
  if (location.hash === '#snow-globe') {
    history.replaceState(history.state, '', location.pathname + location.search)
    el('globeButton').focus({ preventScroll: true })
  }
}
el('openGauge').onclick = () => {
  replay.pause()
  openGauge(metric, site, model.rows[0].tz)
}
el('details').onclick = el('about').onclick = () => el('info').showModal()
document.querySelectorAll('dialog').forEach((d) => {
  d.querySelector('.close').onclick = () => d.close()
  d.onclick = (e) => {
    const r = d.getBoundingClientRect()
    if (
      e.target === d &&
      (e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom)
    )
      d.close()
  }
})
function choose(location) {
  el('locations').close()
  load(location, radius)
}
const suggestions = [
  home,
  { name: 'Calumet', region: 'MI', lat: 47.2467, lon: -88.454 },
  { name: 'Marquette', region: 'MI', lat: 46.544, lon: -87.395 },
]
function results(items) {
  el('results').replaceChildren()
  for (const r of items) {
    const b = document.createElement('button')
    b.textContent = [r.name, r.region].filter(Boolean).join(', ')
    b.onclick = () => choose(r)
    el('results').append(b)
  }
}
const placeButton = el('place')
let brushStart
let swiped = false
placeButton.addEventListener('pointerdown', (event) => {
  if (!event.isPrimary) return
  swiped = false
  if (event.pointerType === 'mouse') return
  brushStart = { id: event.pointerId, x: event.clientX }
  placeButton.setPointerCapture(event.pointerId)
})
function trackBrush(event) {
  if (event.pointerId !== brushStart?.id) return
  if (Math.abs(event.clientX - brushStart.x) >= 8) swiped = true
  if (event.type !== 'pointermove') brushStart = null
}
placeButton.addEventListener('pointermove', trackBrush)
placeButton.addEventListener('pointerup', trackBrush)
placeButton.addEventListener('pointercancel', () => { brushStart = null })
placeButton.onclick = (event) => {
  // A touch drag can generate a click on release. Keep keyboard activation.
  if (swiped && event.detail !== 0) return
  el('geo').textContent = ''
  el('query').value = ''
  results(suggestions)
  el('locations').showModal()
}
let timeout
el('query').oninput = () => {
  clearTimeout(timeout)
  const q = el('query').value.trim()
  el('geo').textContent = ''
  if (q.length < 2) return results(suggestions)
  results([])
  timeout = setTimeout(async () => {
    try {
      const found = await search(q)
      if (el('query').value.trim() !== q) return
      if (!found.length)
        el('geo').textContent = 'No matches. Try another city or postal code.'
      results(found)
    } catch {
      el('geo').textContent = 'City search unavailable. Try a nearby preset.'
      results(suggestions)
    }
  }, 300)
}
function locate() {
  const id = ++geoRequest
  el('geo').textContent = 'Finding your location…'
  function failed() {
    if (id === geoRequest)
      el('geo').textContent =
        'Location unavailable. Search for a city or postal code.'
  }
  if (!navigator.geolocation) return failed()
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => {
      if (id !== geoRequest) return
      if (Math.abs(coords.latitude) > 85) return failed()
      choose({
        name: 'My location',
        lat: +coords.latitude.toFixed(3),
        lon: +coords.longitude.toFixed(3),
        gps: true,
      })
    },
    failed,
    { timeout: 9500, maximumAge: 0 },
  )
}
el('locate').onclick = locate
el('locations').onclose = () => geoRequest++
setInterval(() => {
  if (!document.hidden && replay.position === null) refresh()
}, 900000)
document.addEventListener('visibilitychange', () => {
  if (!model) return
  renderConditions(model.rows[chosen], true)
  if (replay.position !== null) return
  if (!document.hidden && Date.now() / 1000 - model.rows[0].current.time > 900)
    refresh()
})
async function start() {
  const saved = JSON.parse(localStorage.getItem('place') || 'null')
  display(
    await snapshot(),
    home,
    10,
    geography(layout(home, 10)).catch(() => null),
  )
  if (saved && (saved.lat !== home.lat || saved.lon !== home.lon))
    await load(saved, 10)
  else {
    el('sync').onclick = refresh
    refresh()
  }
  if (!saved)
    navigator.permissions
      ?.query({ name: 'geolocation' })
      .then((p) => {
        if (p.state === 'granted') locate()
      })
      .catch(() => {})
}
function openLinkedGlobe() {
  if (location.hash === '#snow-globe' && !globe.open) showGlobe()
}
start().then(() => {
  openLinkedGlobe()
  window.addEventListener('hashchange', openLinkedGlobe)
})
