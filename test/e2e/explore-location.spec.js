const path = require('path')
const { test: base, expect } = require('./fixtures')
const { waitForAppReady } = require('./utils')

// An isolated renderer window without the app's frozen contextBridge API lets
// the fixture supply deterministic IPC responses without touching real data.
const test = base.extend({
  window: [
    async ({ electronApp }, use) => {
      // Do not mistake the app's delayed startup window for our fixture window.
      await waitForAppReady(electronApp)
      const ready = electronApp.waitForEvent('window')
      await electronApp.evaluate(async ({ BrowserWindow }) => {
        // Real pointer events and the hover/map ResizeObserver callbacks need
        // a visible renderer; hidden windows throttle requestAnimationFrame.
        const window = new BrowserWindow({
          width: 1440,
          height: 900,
          useContentSize: true,
          show: true
        })
        await window.loadURL('about:blank')
      })
      const window = await ready
      await window.setViewportSize({ width: 1440, height: 900 })
      await window.route('**/World_Imagery/**', (route) => route.abort())
      await window.route(/https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.abort())
      await use(window)
      await window.close()
    },
    { scope: 'worker' }
  ]
})

const workspaceKey = 'exploreWorkspace:location-click-test'
const readArea = (window) =>
  window.evaluate((key) => JSON.parse(localStorage.getItem(key)).areaFilter, workspaceKey)
const readView = (window) =>
  window.evaluate(() => {
    const map = window.exploreLocationMap
    const bounds = map.getBounds()
    return {
      zoom: map.getZoom(),
      bounds: {
        north: bounds.getNorth(),
        south: bounds.getSouth(),
        east: bounds.getEast(),
        west: bounds.getWest()
      }
    }
  })

// Chart queries can briefly collapse/re-expand the chart row. Wait for the
// actual layout transitions (not a fixed sleep) before navigating the map or
// comparing a frozen area snapshot with its viewport.
async function settleMapLayout(window) {
  await expect(window.getByRole('button', { name: 'Expand timeline' })).toBeVisible()
  await window.evaluate(async () => {
    await new Promise(requestAnimationFrame)
    await Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation.effect.getComputedTiming().endTime !== Infinity)
        .map((animation) => animation.finished.catch(() => {}))
    )
    await new Promise(requestAnimationFrame)
    window.exploreLocationMap.invalidateSize({ animate: false })
  })
}

// Exercise actual Explore markers and area-filter persistence without
// downloading observations or querying a database.
test.describe('Explore location click', () => {
  let server
  let fixtureUrl

  test.beforeAll(async () => {
    const [{ createServer }, { default: react }, { default: tailwindcss }] = await Promise.all([
      import('vite'),
      import('@vitejs/plugin-react'),
      import('@tailwindcss/vite')
    ])
    server = await createServer({
      configFile: false,
      root: path.resolve(__dirname, '../..'),
      cacheDir: 'node_modules/.vite/e2e-explore-location',
      optimizeDeps: { entries: ['test/e2e/fixtures/explore-location.html'] },
      plugins: [react(), tailwindcss()],
      server: { host: '127.0.0.1', port: 0 }
    })
    await server.listen()
    // Finish the initial module crawl before the first renderer requests dependencies.
    await server.environments.client.warmupRequest('/test/e2e/fixtures/explore-location.jsx')
    await server.environments.client.waitForRequestsIdle()
    fixtureUrl = `http://127.0.0.1:${server.httpServer.address().port}/test/e2e/fixtures/explore-location.html`
  })

  test.beforeEach(async ({ window }) => {
    await window.goto(fixtureUrl)
    await expect(window.locator('img.leaflet-marker-icon')).toHaveCount(2)
    await expect
      .poll(() =>
        window.evaluate(() => window.exploreLocationCalls.some((c) => c.method === 'dailyActivity'))
      )
      .toBe(true)
    await settleMapLayout(window)
  })

  test.afterAll(async () => {
    await server?.close()
  })

  test('replaces an existing filter, supports keyboard activation, and never zooms out', async ({
    window
  }) => {
    await window
      .locator('.leaflet-container')
      .getByRole('button', { name: 'Filter to this area', exact: true })
      .click()
    const oldArea = await readArea(window)
    await settleMapLayout(window)
    await window.evaluate(() => window.exploreLocationMap.setView([50, 4], 18, { animate: false }))
    const marker = window.getByTestId('location-50-4')
    await marker.focus()
    await marker.press('Enter')
    const view = await readView(window)
    expect(view.zoom).toBe(18)
    expect(await readArea(window)).toEqual(view.bounds)
    expect(await readArea(window)).not.toEqual(oldArea)
  })

  test('cluster clicks still expand locations without applying an area filter', async ({
    window
  }) => {
    await window.evaluate(() =>
      window.exploreLocationMap.setView([50.05, 4.05], 6, { animate: false })
    )
    const cluster = window.locator('.leaflet-marker-icon').first()
    await cluster.click()
    await expect.poll(async () => (await readView(window)).zoom).toBeGreaterThan(6)
    expect(await readArea(window)).toBeNull()
  })
})
