import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ['--enable-unsafe-swiftshader'],
})
const url = process.env.PREVIEW_URL || 'http://127.0.0.1:5173/'
try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 900 } })
  const errors = []
  page.on('console', (msg) => {
    if (msg.text().includes('Shader Error')) errors.push(msg.text())
  })
  page.on('pageerror', (err) => errors.push(err.message))
  await page.goto(url)
  assert.equal(await page.title(), 'Driftline')
  assert.equal(await page.locator('h1 img').getAttribute('alt'), 'Driftline')
  await page.waitForSelector('#splash', { state: 'detached', timeout: 5000 })
  await page.waitForSelector('#sync.fresh')
  await page.click('#openGauge')
  assert.match(await page.innerText('#averageTotal'), /20-year avg/)
  assert.ok(await page.isVisible('#averageMark'))
  async function checkTrend() {
    assert.equal(await page.locator('#seasonTrend path[d]').count(), 3)
    assert.equal(await page.innerText('.trend-key .this-season b'), await page.innerText('#gaugeTotal'))
    for (const [key, ref] of [['last-season', '#priorTotal'], ['season-mean', '#averageTotal']]) {
      const value = await page.innerText('.trend-key .' + key + ' b')
      assert.ok((await page.innerText(ref)).startsWith(value))
    }
    const slider = page.locator('#trendDay')
    const cutoff = Number(await slider.inputValue())
    const end = Number(await slider.getAttribute('max'))
    for (const key of ['this-season', 'last-season', 'season-mean']) {
      const path = await page.locator('#seasonTrend path.' + key).getAttribute('d')
      assert.equal(path.split('L').length, 1 + (key === 'this-season' ? cutoff : end))
    }
    await slider.press('Home')
    assert.equal(await slider.inputValue(), '0')
    await slider.press('ArrowRight')
    assert.equal(await slider.inputValue(), '1')
    await slider.press('End')
    assert.equal(await slider.inputValue(), await slider.getAttribute('max'))
    if (cutoff < end) {
      assert.equal(await page.innerText('.trend-key .this-season b'), '—')
      assert.ok(await page.isVisible('#trendEndpoint'))
      assert.equal(await page.isVisible('#trendCursor .this-season'), false)
    }
  }
  await checkTrend()
  await page.locator('#seasons button').filter({ hasText: '1978–79' }).click()
  assert.equal(await page.isVisible('#averageMark'), false)
  assert.equal(await page.isVisible('#seasonTrend'), false)
  assert.equal(await page.innerText('#gaugeTotal'), '390.4″')
  await page.locator('#gaugeMonths button').filter({ hasText: 'Dec' }).click()
  assert.equal(await page.innerText('#monthValue'), 'Dec · 116.4″')
  await page.keyboard.press('Escape')
  assert.equal(await page.evaluate(() => document.activeElement.id), 'openGauge')
  await page.click('#neighborhood')
  await page.waitForSelector('#neighborhood[aria-pressed=true]')
  await page.waitForFunction(() =>
    document
      .querySelector('#features')
      .textContent.includes('mapped building footprints'),
  )
  const total = await page.innerText('#amount')
  await page.getByRole('button', { name: 'Snow Globe', exact: true }).click()
  await page.waitForSelector('#globeStage canvas')
  assert.match(await page.innerText('#globeTitle'), /Houghton/)
  assert.doesNotMatch(await page.innerText('#globeStatus'), /Terrain only/)
  await page.click('#shake')
  await page.focus('#globeStage canvas')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Space')
  await page.keyboard.press('Escape')
  await page.waitForSelector('#globeStage canvas', { state: 'detached' })
  assert.equal(await page.evaluate(() => document.activeElement.id), 'globeButton')
  assert.equal(await page.innerText('#amount'), total)
  assert.equal(await page.getAttribute('#neighborhood', 'aria-pressed'), 'true')
  await page.click('#play')
  await page.waitForFunction(
    () => Number(document.querySelector('#scrubber').value) < 24,
  )
  await page.click('#play')
  await page.focus('#scrubber')
  await page.keyboard.press('Home')
  assert.equal(await page.innerText('#amount'), '0.0″')
  await page.keyboard.press('ArrowRight')
  assert.equal(await page.inputValue('#scrubber'), '1')
  await page.keyboard.press('End')
  assert.equal(await page.innerText('#amount'), total)
  await page.click('#done')
  assert.equal(await page.innerText('#conditionsTitle'), 'Current conditions')
  await page.mouse.click(724, 366)
  await page.waitForSelector('.marker:has-text("≈")')
  await page.selectOption('#period', { index: 2 })
  assert.equal(await page.innerText('#metric'), 'Snow forecast')
  await page.click('#settings')
  await page.selectOption('#units', 'metric')
  await page.keyboard.press('Escape')
  assert.match(await page.innerText('#amount'), /cm/)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.click('#openGauge')
  assert.match(await page.innerText('#averageTotal'), /cm/)
  await page.locator('#seasons button').last().click()
  assert.equal(await page.innerText('#gaugeTotal'), '991.6 cm')
  await page.click('#gauge .close')
  await page.click('#place')
  await page.fill('#query', 'Marquette')
  await page
    .locator('#results button')
    .filter({ hasText: 'Marquette, Michigan' })
    .first()
    .click()
  await page.waitForFunction(() =>
    document.querySelector('#location').textContent.startsWith('Marquette'),
  )
  assert.equal(await page.innerText('#gaugeButton'), 'Keweenaw Snow Gauge')
  await page.click('#place')
  await page.fill('#query', 'Chicago')
  await page.locator('#results button').filter({ hasText: 'Chicago, Illinois' }).first().click()
  await page.waitForSelector('#location:has-text("Chicago")')
  await page.reload()
  await page.waitForSelector('#location:has-text("Chicago")')
  assert.equal(await page.innerText('#gaugeButton'), 'Season Tracker')
  await page.route('https://archive-api.open-meteo.com/**', (r) => r.abort(), { times: 1 })
  await page.click('#openGauge')
  await page.waitForSelector('#seasonRetry')
  assert.equal(await page.locator('#countyMethod').isVisible(), false)
  assert.equal(await page.locator('#gaugeTotal').isVisible(), false)
  await page.route(/archive-api.*models=era5/, (r) => r.abort(), { times: 1 })
  await page.click('#seasonRetry')
  await page.waitForSelector('#averageGap:has-text("unavailable")')
  assert.equal(await page.locator('#seasonTrend path[d]').count(), 2)
  assert.equal(await page.innerText('.trend-key .season-mean b'), 'Unavailable')
  await page.keyboard.press('Escape')
  await page.click('#openGauge')
  await page.waitForSelector('#averageMark')
  assert.match(await page.innerText('#averageTotal'), /cm .*20-year avg/)
  await checkTrend()
  assert.ok(await page.isVisible('#priorMark'))
  assert.match(await page.innerText('#gaugeTotal'), /cm/)
  assert.match(await page.innerText('#seasonLocation'), /Chicago/)
  assert.equal(await page.locator('#gaugeMonths button').count(), 12)
  assert.equal(await page.locator('#recordMark').isVisible(), false)
  await page.locator('#seasons button').last().click()
  assert.equal(await page.isVisible('#averageMark'), false)
  assert.match(await page.innerText('#gaugeDate'), /^Jul .*Jun/)
  await page.locator('#seasons button').first().click()
  assert.ok(await page.isVisible('#averageMark'))
  await page.keyboard.press('Escape')
  assert.deepEqual(errors, [])
  const gps = await browser.newPage({
    permissions: ['geolocation'],
    geolocation: { latitude: 47.247, longitude: -88.454 },
  })
  await gps.goto(url)
  await gps.waitForFunction(
    () => document.querySelector('#location').textContent === 'My location',
  )
  assert.equal(await gps.evaluate(() => localStorage.getItem('place')), null)
  assert.equal(await gps.innerText('#gaugeButton'), 'Keweenaw Snow Gauge')
  await gps.context().setGeolocation({ latitude: 41.85, longitude: -87.65 })
  await gps.click('#place')
  await gps.click('#locate')
  await gps.waitForSelector('#gaugeButton:has-text("Season Tracker")')
  assert.equal(await gps.evaluate(() => localStorage.getItem('place')), null)
  const offline = await browser.newPage({
    permissions: [],
    reducedMotion: 'reduce',
    hasTouch: true,
  })
  await offline.route('**/houghton.json', async (route) => {
    const sample = await (await route.fetch()).json()
    sample.forecast[0].current.weather_code = 73
    await route.fulfill({ json: sample })
  })
  await offline.route('https://**/*', (r) => r.abort())
  await offline.route('**/api/keweenaw', (r) => r.abort())
  await offline.goto(url)
  assert.equal(await offline.locator('#splash').count(), 0)
  await offline.waitForSelector('#status:has-text("offline")')
  const iconAnimations = () =>
    offline.locator('#weatherIcon').evaluate(
      (icon) => icon.getAnimations({ subtree: true }).length,
    )
  assert.equal(await iconAnimations(), 0)
  await offline.click('#openGlobe')
  await offline.waitForSelector('#globeStatus button')
  await offline.click('#globe .close')
  await offline.click('#settings')
  await offline.check('#motion')
  await offline.keyboard.press('Escape')
  assert.equal(await iconAnimations(), 6)

  const bars = offline.locator('#chart button')
  const tooltip = offline.locator('#chart output:visible')
  const checkHour = async (i) => {
    assert.equal(await tooltip.textContent(), await bars.nth(i).getAttribute('aria-label'))
  }
  // Hover through the transparent slider without entering replay.
  for (const i of [0, 20, 23]) {
    await bars.nth(i).hover({ force: true })
    await checkHour(i)
  }
  assert.equal(await offline.innerText('#chartTitle'), 'Hourly snowfall')
  await offline.mouse.move(0, 0)
  assert.equal(await tooltip.count(), 0)
  await offline.focus('#scrubber')
  await offline.keyboard.press('Home')
  await checkHour(0)
  await offline.click('#done')
  await offline.click('#next')
  await bars.nth(5).tap()
  await checkHour(5)
  // The local date can be ahead of the last report. Scrubbing must not move it.
  await offline.clock.setFixedTime(new Date('2026-12-22T03:00:00Z'))
  await offline.click('#openGauge')
  const marker = offline.locator('#trendToday')
  assert.equal(await marker.getAttribute('datetime'), '2026-12-21')
  assert.equal(await marker.innerText(), 'Today')
  const markerX = () => marker.evaluate(el => el.getBoundingClientRect().left)
  const before = await markerX()
  assert.match(await offline.innerText('#gaugeDate'), /County report checked/)
  assert.equal(await offline.innerText('#averageGap'), '51.61″ below average')
  assert.equal(await offline.innerText('.trend-key .season-mean b'), '66.36″')
  await offline.locator('#trendDay').tap()
  assert.equal(await markerX(), before)
  assert.match(await offline.innerText('#trendDate'), /Jan /)
  assert.equal(await offline.innerText('.trend-key .this-season b'), '—')
  assert.match(await offline.innerText('.trend-key .last-season b'), /″/)
  assert.match(await offline.innerText('.trend-key .season-mean b'), /″/)
  await offline.keyboard.press('Escape')
  await offline.clock.setFixedTime(new Date('2027-07-15T12:00:00Z'))
  await offline.click('#openGauge')
  assert.equal(await marker.count(), 0)
  await offline.keyboard.press('Escape')
  await offline.click('#place')
  await offline.click('#locate')
  await offline.waitForSelector('#geo:has-text("unavailable")')
  console.log(
    'Neighborhood, probe, units, search, GPS and offline checks passed',
  )
} finally {
  await browser.close()
}
