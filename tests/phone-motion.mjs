import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({
    isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 },
  })
  const errors = []
  page.on('pageerror', err => errors.push(err.message))
  await page.addInitScript(() => {
    window.requests = 0
    window.homeRequests = 0
    let inHomeTap = false
    document.addEventListener('click', event => {
      inHomeTap = !!event.target.closest('#globeButton')
    }, true)
    document.addEventListener('click', () => { inHomeTap = false })
    window.listeners = new Set()
    for (const name of ['addEventListener', 'removeEventListener']) {
      const original = window[name]
      window[name] = function (type, listener, options) {
        if (type === 'devicemotion') {
          if (name === 'addEventListener') {
            window.listeners.add(listener)
            // Start the simulated sensor with the listener, even when
            // software WebGL delays Playwright's next interaction.
            if (!window.noReadings) queueMicrotask(() => {
              if (window.listeners.has(listener))
                listener({ timeStamp: 0, rotationRate: { beta: 0 } })
            })
          } else window.listeners.delete(listener)
          return
        }
        return original.call(this, type, listener, options)
      }
    }
    DeviceMotionEvent.requestPermission = async () => {
      window.requests++
      if (inHomeTap && navigator.userActivation.isActive) window.homeRequests++
      return window.permission
    }
  })
  const url = process.env.PREVIEW_URL || 'http://127.0.0.1:5173/'
  await page.goto(url)
  const open = async () => {
    await page.getByRole('button', { name: 'Snow Globe', exact: true }).tap()
    await page.waitForSelector('#globeStage canvas')
  }
  const close = async () => {
    await page.tap('#globe .close')
    await page.waitForSelector('#globeStage canvas', { state: 'detached' })
    assert.equal(await page.evaluate(() => window.listeners.size), 0)
  }
  const toggle = page.locator('#phoneMotion')
  const status = page.locator('#globeStatus')
  const sample = (timeStamp, beta) => page.evaluate(([timeStamp, beta]) => {
    for (const read of window.listeners) read({ timeStamp, rotationRate: { beta } })
  }, [timeStamp, beta])
  assert.equal(await page.evaluate(() => window.requests), 0)
  await page.evaluate(() => window.permission = 'granted')
  await open()
  assert.equal(await page.evaluate(() => window.homeRequests), 1)
  await sample(50, -240)
  assert.match(await status.innerText(), /Shake your phone/)
  await sample(160, 215)
  assert.equal(await status.innerText(), 'Shake detected')
  assert.equal(await page.evaluate(() => window.listeners.size), 1)
  const hidePage = hidden => page.evaluate(value => {
    Object.defineProperty(document, 'hidden', { configurable: true, value })
    document.dispatchEvent(new Event('visibilitychange'))
    delete document.hidden
  }, hidden)
  await hidePage(true)
  assert.equal(await page.evaluate(() => window.listeners.size), 0)
  await hidePage(false)
  await sample(210, 0)
  assert.equal(await page.evaluate(() => window.listeners.size), 1)
  if (process.env.CAPTURE) await page.screenshot({ path: '/private/tmp/globe-on.png' })
  await page.setViewportSize({ width: 667, height: 375 })
  if (process.env.CAPTURE) await page.screenshot({ path: '/private/tmp/globe-side.png' })
  await close()
  await open()
  await sample(0, 0)
  assert.equal(await page.evaluate(() => window.requests), 1)
  assert.equal(await page.evaluate(() => window.listeners.size), 1)
  await toggle.tap()
  assert.equal(await page.evaluate(() => window.listeners.size), 0)
  await close()
  await open()
  assert.equal(await page.evaluate(() => window.requests), 1)
  assert.equal(await page.evaluate(() => window.listeners.size), 0)
  await page.evaluate(() => {
    delete DeviceMotionEvent.requestPermission
    window.noReadings = true
  })
  await toggle.tap()
  await page.waitForSelector('#globeStatus:has-text("No motion data")')
  assert.equal(await page.evaluate(() => window.listeners.size), 0)
  await page.evaluate(() => window.noReadings = false)
  await toggle.tap()
  await sample(0, 0)
  assert.match(await status.innerText(), /Shake your phone/)
  await toggle.tap()
  await page.evaluate(() => {
    DeviceMotionEvent.requestPermission = () => new Promise(resolve => {
      window.grant = () => resolve('granted')
    })
  })
  await toggle.tap()
  await close()
  await page.evaluate(() => window.grant())
  assert.equal(await page.evaluate(() => window.listeners.size), 0)
  await page.evaluate(() => delete window.DeviceMotionEvent)
  await open()
  assert.equal(await toggle.isVisible(), false)
  await close()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.reload()
  await open()
  assert.equal(await toggle.isVisible(), false)
  await page.tap('#shake')
  await close()
  assert.equal(await page.evaluate(() => window.requests), 0)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto(url + '#snow-globe')
  await page.reload()
  await page.waitForSelector('#globeStage canvas')
  assert.equal(await page.evaluate(() => window.requests), 0)
  await page.evaluate(() => window.permission = 'granted')
  await toggle.tap()
  await sample(10, 0)
  assert.match(await status.innerText(), /Shake your phone/)
  await close()
  await page.reload()
  await page.evaluate(() => window.permission = 'denied')
  await open()
  assert.match(await status.innerText(), /blocked/)
  assert.equal(await page.evaluate(() => window.listeners.size), 0)
  await page.tap('#shake')
  await close()
  await open()
  assert.equal(await page.evaluate(() => window.requests), 1)
  await close()
  assert.deepEqual(errors, [])
  console.log('Mobile motion permission, fallback, cleanup and reduced motion passed')
} finally {
  await browser.close()
}
