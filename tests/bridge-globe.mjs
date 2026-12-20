// Run after npm run build. Uses the same public map tiles as the application.
import { preview } from 'vite'
import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'

const server = await preview({ preview: { host: '127.0.0.1', port: 5277 } })
let browser
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ['--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.text().includes('Shader Error')) errors.push(m.text())
  })
  const capture = async (name) => {
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    )
    if (process.env.CAPTURE)
      await page.screenshot({ path: process.env.CAPTURE + '-' + name + '.png' })
  }
  const url = server.resolvedUrls.local[0]
  await page.goto(url + '#snow-globe')
  const globe = page.locator('#globeStage canvas')
  await globe.waitFor({ timeout: 25000 })
  assert.match(
    await globe.getAttribute('aria-label'),
    /Houghton · Hancock · Portage Lake Lift Bridge/,
  )
  assert.doesNotMatch(await page.innerText('#globeStatus'), /Terrain only/)
  assert.ok(
    await globe.evaluate((el) => el.classList.contains('bridge-closeup')),
  )
  await capture('portrait')
  const client = await page.context().newCDPSession(page)
  const zoom = () => globe.getAttribute('aria-description')
  const initialZoom = await zoom()
  async function pinch(from, to, cancel = false) {
    const touch = (type, gap) => client.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: gap ? [
        { id: 1, x: 195 - gap / 2, y: 430 },
        { id: 2, x: 195 + gap / 2, y: 430 },
      ] : [],
    })
    await touch('touchStart', from)
    for (let i = 1; i <= 4; i++)
      await touch('touchMove', from + (to - from) * i / 4)
    await touch(cancel ? 'touchCancel' : 'touchEnd')
    assert.equal(await page.evaluate(() => visualViewport.scale), 1)
  }
  await pinch(100, 200)
  assert.ok(parseInt(await zoom()) > parseInt(initialZoom) * 1.9)
  await capture('detail')
  await pinch(100, 240, true)
  assert.equal(await zoom(), '400% zoom')
  await pinch(300, 50)
  assert.equal(await zoom(), '80% zoom')
  await capture('full')
  await page.tap('#globe .close')
  await globe.waitFor({ state: 'detached' })
  await page.tap('#openGlobe')
  await globe.waitFor()
  assert.equal(await zoom(), initialZoom)
  await page.tap('#shake')
  await globe.press('ArrowRight')
  await globe.press('ArrowLeft')
  await page.setViewportSize({ width: 667, height: 375 })
  await capture('side')
  await page.setViewportSize({ width: 1280, height: 800 })
  await capture('wide')
  assert.ok(
    await globe.evaluate((el) => !el.classList.contains('bridge-closeup')),
  )
  const rect = await globe.boundingBox()
  await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2)
  await page.mouse.down()
  await page.mouse.move(
    rect.x + rect.width / 2 + 105,
    rect.y + rect.height / 2,
    { steps: 6 },
  )
  await page.mouse.up()
  await globe.press('Space')
  await page.keyboard.press('Escape')
  await globe.waitFor({ state: 'detached' })
  assert.equal(await page.innerText('#location'), 'Houghton, MI')
  await page.setViewportSize({ width: 320, height: 568 })
  await page.click('#openGlobe')
  await globe.waitFor()
  await capture('small')
  await page.click('#globe .close')
  await globe.waitFor({ state: 'detached' })
  // Intercept the tile request explicitly. Browser offline mode can still
  // satisfy a repeat request from its HTTP cache.
  const tiles = 'https://tiles.openfreemap.org/**'
  await page.route(tiles, (route) => route.abort('internetdisconnected'))
  await page.click('#openGlobe')
  await page.waitForSelector('#globeStatus button')
  await page.unroute(tiles)
  await page.click('#globeStatus button')
  await globe.waitFor()
  assert.equal(await globe.count(), 1)
  assert.deepEqual(errors, [])
  console.log(
    'Bridge view, pinch zoom, keyboard, drag, shake, resize, map state, reopen and offline retry passed',
  )
} finally {
  await browser?.close()
  await server.close()
}
