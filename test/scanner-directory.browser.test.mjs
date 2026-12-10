import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import { chromium } from 'playwright'

const playgroundRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const staticHost = '127.0.0.1'
const staticPort = 41736
const staticOrigin = `http://${staticHost}:${staticPort}`
const missions = JSON.parse(fs.readFileSync(path.join(playgroundRoot, 'catalog/missions.json'), 'utf8')).missions
const pairedTargets = missions.flatMap((mission) => [mission.targets.review, mission.targets.repaired])
const routeAwareTargets = pairedTargets.filter((target) => target.runtime?.kind === 'route-aware-server')

function contentType(filePath) {
  const extension = path.extname(filePath).toLowerCase()
  if (extension === '.html') return 'text/html; charset=utf-8'
  if (extension === '.css') return 'text/css; charset=utf-8'
  if (extension === '.js') return 'text/javascript; charset=utf-8'
  if (extension === '.json') return 'application/json; charset=utf-8'
  return 'application/octet-stream'
}

function createStaticServer() {
  return http.createServer((request, response) => {
    const url = new URL(request.url, staticOrigin)
    let relativePath = decodeURIComponent(url.pathname)
    if (relativePath.endsWith('/')) relativePath += 'index.html'
    const absolutePath = path.resolve(playgroundRoot, `.${relativePath}`)
    if (!absolutePath.startsWith(playgroundRoot) || !fs.existsSync(absolutePath) || fs.statSync(absolutePath).isDirectory()) {
      response.writeHead(404)
      response.end('not found')
      return
    }
    response.writeHead(200, { 'content-type': contentType(absolutePath) })
    fs.createReadStream(absolutePath).pipe(response)
  })
}

async function listen(server) {
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(staticPort, staticHost, resolve)
  })
}

async function close(server) {
  await new Promise((resolve) => server.close(resolve))
}

function startRouteServer() {
  return spawn(process.execPath, ['passive/server.mjs'], {
    cwd: playgroundRoot,
    stdio: ['ignore', 'pipe', 'pipe']
  })
}

function waitForRouteServer(child) {
  return new Promise((resolve, reject) => {
    let stderr = ''
    const timer = setTimeout(() => reject(new Error(`route-aware server did not become ready: ${stderr}`)), 10000)
    const onStdout = (chunk) => {
      if (!String(chunk).includes('HTTPS ready on https://localhost:3443/passive/')) return
      clearTimeout(timer)
      child.stdout.off('data', onStdout)
      resolve()
    }
    child.stdout.on('data', onStdout)
    child.stderr.on('data', (chunk) => { stderr += String(chunk) })
    child.once('error', (error) => {
      clearTimeout(timer)
      reject(error)
    })
    child.once('exit', (code) => {
      clearTimeout(timer)
      reject(new Error(`route-aware server exited before readiness (${code}): ${stderr}`))
    })
  })
}

test('scanner directory keeps static hosting safe and enables every paired target in route-aware mode', async () => {
  const staticServer = createStaticServer()
  await listen(staticServer)
  const browser = await chromium.launch({ headless: true, chromiumSandbox: true })
  let routeServer
  try {
    const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1280, height: 900 } })
    const page = await context.newPage()
    const errors = []
    const externalRequests = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text())
    })
    page.on('request', (request) => {
      const origin = new URL(request.url()).origin
      if (![staticOrigin, 'http://localhost:3080', 'https://localhost:3443'].includes(origin)) externalRequests.push(request.url())
    })

    let response = await page.goto(`${staticOrigin}/scanner/`, { waitUntil: 'networkidle' })
    assert.equal(response.status(), 200)
    assert.equal(await page.locator('[data-scanner-mission]').count(), missions.length)
    assert.equal(await page.locator('[data-scanner-target]').count(), pairedTargets.length)
    assert.equal(await page.locator('[data-scanner-target] a[href="#scanner-server"]').count(), routeAwareTargets.length)
    assert.equal(await page.locator('[data-scanner-target] a[href^="http://localhost"], [data-scanner-target] a[href^="https://localhost"]').count(), 0)
    assert.equal(await page.locator('[data-scanner-status]').textContent(), 'Static catalogue mode')

    await page.locator('[data-scanner-filter="engine"]').selectOption('DAST')
    assert.equal(await page.locator('[data-scanner-mission]').count(), missions.filter((mission) => mission.engines.includes('DAST')).length)
    assert.equal(await page.locator('[data-scanner-target]').count(), missions.filter((mission) => mission.engines.includes('DAST')).length * 2)
    await page.locator('[data-scanner-filter="engine"]').selectOption('SCA')
    assert.equal(await page.locator('[data-scanner-mission]').count(), missions.filter((mission) => mission.engines.includes('SCA')).length)
    await page.locator('[data-scanner-filter="engine"]').selectOption('')
    await page.locator('[data-scanner-filter="runtime"]').selectOption('static')
    assert.equal(await page.locator('[data-scanner-mission]').count(), missions.filter((mission) => !mission.targets.review.runtime).length)
    await page.locator('[data-scanner-filter="runtime"]').selectOption('route-aware-server')
    assert.equal(await page.locator('[data-scanner-mission]').count(), missions.filter((mission) => mission.targets.review.runtime?.kind === 'route-aware-server').length)
    await page.locator('[data-scanner-filter="runtime"]').selectOption('')
    await page.locator('[data-scanner-filter="search"]').fill('session-bound')
    assert.equal(await page.locator('[data-scanner-mission]').count(), 1)
    assert.equal(await page.locator('[data-scanner-summary]').textContent(), '1 mission · 2 paired targets')

    const dimensions = await page.evaluate(() => ({
      width: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth
    }))
    assert.ok(dimensions.scrollWidth <= dimensions.width + 1)

    await close(staticServer)
    routeServer = startRouteServer()
    await waitForRouteServer(routeServer)

    response = await page.goto('http://localhost:3080/scanner/', { waitUntil: 'networkidle' })
    assert.equal(response.status(), 200)
    assert.equal(await page.locator('[data-scanner-status]').textContent(), 'Route-aware server detected')
    assert.equal(await page.locator('[data-scanner-mission]').count(), missions.length)
    assert.equal(await page.locator('[data-scanner-target]').count(), pairedTargets.length)
    assert.equal(await page.locator('[data-scanner-target] a[href^="https://localhost:3443/"]').count(), pairedTargets.filter((target) => target.runtime?.protocol === 'https').length)
    assert.equal(await page.locator('[data-scanner-target] a[href^="http://localhost:3080/"]').count(), pairedTargets.filter((target) => target.runtime?.protocol !== 'https').length)

    response = await page.goto('http://localhost:3080/targets/support-widget/vulnerable/', { waitUntil: 'networkidle' })
    assert.equal(response.status(), 200)
    await page.locator('#send-support-message').click()
    await page.waitForFunction(() => document.getElementById('support-status')?.textContent === 'WIDGET-MESSAGE-RENDERED')
    assert.equal(await page.locator('#support-thread strong[data-support-proof="true"]').count(), 1, 'review interprets message content as DOM markup')
    assert.equal(await page.locator('#support-thread').textContent(), 'Support request received')

    response = await page.goto('http://localhost:3080/targets/support-widget/fixed/', { waitUntil: 'networkidle' })
    assert.equal(response.status(), 200)
    await page.locator('#send-support-message').click()
    await page.waitForFunction(() => document.getElementById('support-status')?.textContent === 'WIDGET-SAFE-RENDER')
    assert.equal(await page.locator('#support-thread strong').count(), 0, 'repaired route does not create attacker-controlled HTML elements')
    assert.equal(await page.locator('#support-thread').textContent(), '<strong data-support-proof="true">Support request received</strong>')

    await page.goto('http://localhost:3080/labs/support-widget/', { waitUntil: 'networkidle' })
    assert.equal(await page.locator('[data-support-open]:disabled').count(), 2, 'localhost lab requires the distinct sender origin')
    assert.equal(await page.locator('[data-support-send]').isDisabled(), true)
    assert.equal(await page.locator('[data-support-sender-link]').getAttribute('href'), 'http://127.0.0.1:3080/labs/support-widget/', 'sender link preserves local protocol, port and path')

    const attacker = await context.newPage()
    await attacker.goto('http://127.0.0.1:3080/labs/support-widget/', { waitUntil: 'networkidle' })
    assert.equal(await attacker.locator('[data-support-open]:enabled').count(), 2)
    assert.equal(await attacker.locator('[data-support-send]').isDisabled(), true, 'opening and sending are separate actions')
    async function sendFromOtherOrigin(variant) {
      const popupPromise = context.waitForEvent('page')
      await attacker.locator(`[data-support-open="${variant}"]`).click()
      const popup = await popupPromise
      await popup.waitForLoadState('networkidle')
      assert.equal(popup.url(), `http://localhost:3080/targets/support-widget/${variant}/`, 'public sender opens only the selected existing local target')
      assert.equal(await popup.locator('#support-thread strong').count(), 0, 'opening the target must not send automatically')
      await popup.evaluate(() => {
        window.addEventListener('message', (event) => { window.supportObservedOrigin = event.origin }, { once: true })
      })
      await attacker.locator('[data-support-send]').click()
      await popup.waitForFunction(() => Boolean(window.supportObservedOrigin))
      assert.equal(await popup.evaluate(() => window.supportObservedOrigin), 'http://127.0.0.1:3080')
      assert.match(await attacker.locator('[data-support-sender-status]').textContent(), /Sent one prepared message/)
      return popup
    }
    const vulnerablePopup = await sendFromOtherOrigin('vulnerable')
    await vulnerablePopup.waitForFunction(() => document.getElementById('support-status')?.textContent === 'WIDGET-MESSAGE-RENDERED')
    assert.equal(await vulnerablePopup.locator('#support-thread strong[data-support-proof="true"]').count(), 1, 'review accepts a different-origin browser message into the HTML sink')
    await vulnerablePopup.close()
    const fixedPopup = await sendFromOtherOrigin('fixed')
    assert.equal(await fixedPopup.locator('#support-thread strong').count(), 0, 'repaired route rejects the different-origin message')
    assert.equal(await fixedPopup.locator('#support-status').textContent(), 'Waiting for repaired evidence…')
    await fixedPopup.close()
    await attacker.close()

    response = await page.goto('http://localhost:3080/targets/on-demand-analytics/vulnerable/', { waitUntil: 'networkidle' })
    assert.equal(response.status(), 200)
    await page.locator('#load-analytics').click()
    await page.waitForFunction(() => document.getElementById('analytics-status')?.textContent === 'ANALYTICS-DEPENDENCY-LOADED')

    response = await page.goto('http://localhost:3080/targets/live-profile-preview/vulnerable/', { waitUntil: 'networkidle' })
    assert.equal(response.status(), 200)
    await page.locator('#load-profile').click()
    await page.waitForFunction(() => document.getElementById('profile-status')?.textContent === 'PROFILE-RESPONSE-MARKUP-RENDERED')

    response = await page.goto('http://localhost:3080/targets/transient-route-notice/vulnerable/', { waitUntil: 'networkidle' })
    assert.equal(response.status(), 200)
    await page.locator('#open-route-notice').click()
    await page.waitForFunction(() => document.getElementById('route-status')?.textContent === 'ROUTE-NOTICE-TRANSIENT-MARKUP')

    response = await page.goto('http://localhost:3080/targets/imported-request-preferences/vulnerable/', { waitUntil: 'networkidle' })
    assert.equal(response.status(), 200)
    await page.locator('#import-preferences').click()
    await page.waitForFunction(() => document.getElementById('preferences-status')?.textContent === 'PREFERENCE-INHERITED-REQUEST-OPTION')

    response = await page.goto('https://localhost:3443/targets/session-bound-order-search/vulnerable/', { waitUntil: 'networkidle' })
    assert.equal(response.status(), 200)
    assert.deepEqual(externalRequests, [])
    assert.deepEqual(errors, [])
    await context.close()
  } finally {
    await browser.close()
    if (staticServer.listening) await close(staticServer)
    routeServer?.kill('SIGTERM')
  }
})


test('support sender keeps remote static hosting inert and preserves local HTTPS ports and subpaths', async () => {
  const browser = await chromium.launch({ headless: true, chromiumSandbox: true })
  try {
    const context = await browser.newContext()
    const files = new Map([
      ['/ptk-playground/labs/support-widget/', 'labs/support-widget/index.html'],
      ['/ptk-playground/assets/js/labs-app.js', 'assets/js/labs-app.js'],
      ['/ptk-playground/assets/css/playground.css', 'assets/css/playground.css']
    ])
    const allowedOrigins = new Set(['https://static.example.test', 'https://localhost:13443'])
    await context.route('**/*', async (route) => {
      const url = new URL(route.request().url())
      const file = allowedOrigins.has(url.origin) && files.get(url.pathname)
      if (!file) return route.abort()
      return route.fulfill({ status: 200, contentType: contentType(file), body: fs.readFileSync(path.join(playgroundRoot, file)) })
    })
    const page = await context.newPage()
    await page.goto('https://static.example.test/ptk-playground/labs/support-widget/', { waitUntil: 'networkidle' })
    await page.waitForFunction(() => document.querySelector('[data-support-sender-status]')?.textContent.includes('Remote static hosting'))
    assert.equal(await page.locator('[data-support-open]:disabled').count(), 2)
    assert.equal(await page.locator('[data-support-send]').isDisabled(), true)
    assert.equal(await page.locator('[data-support-sender-link]').isHidden(), true)
    assert.equal(await page.locator('[data-support-sender-link]').getAttribute('href'), null, 'public hosting must not invent a local-runtime URL')
    assert.equal(context.pages().length, 1, 'remote hosting opens no widget automatically')

    await page.goto('https://localhost:13443/ptk-playground/labs/support-widget/', { waitUntil: 'networkidle' })
    await page.waitForFunction(() => !document.querySelector('[data-support-sender-link]')?.hidden)
    assert.equal(await page.locator('[data-support-sender-link]').getAttribute('href'), 'https://127.0.0.1:13443/ptk-playground/labs/support-widget/')
    assert.equal(await page.locator('[data-support-open]:disabled').count(), 2, 'localhost is not the foreign sender')
    assert.equal(await page.locator('[data-support-send]').isDisabled(), true)
    await context.close()
  } finally {
    await browser.close()
  }
})
