import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const host = '127.0.0.1'
const selected = 'https://example.invalid/ptk-redirect-fixture'
const cases = [
  ['dom-url-navigation', 'btn-assign', 'location'],
  ['dom-url-navigation', 'btn-href', 'location'],
  ['dom-url-navigation', 'btn-replace', 'location'],
  ['open-redirect', 'btn-open', 'popup'],
  ['route-controlled-navigation', 'btn-nav', 'location']
]

async function freePort() {
  const probe = net.createServer()
  await new Promise(resolve => probe.listen(0, host, resolve))
  const port = probe.address().port
  await new Promise(resolve => probe.close(resolve))
  return port
}

function serve(base) {
  return http.createServer((request, response) => {
    const url = new URL(request.url, base)
    let relative = decodeURIComponent(url.pathname).replace(/^\//, '')
    if (relative.endsWith('/')) relative += 'index.html'
    const file = path.resolve(root, relative)
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      response.writeHead(404).end('not found')
      return
    }
    response.writeHead(200, { 'content-type': file.endsWith('.js') ? 'application/javascript' : 'text/html' })
    fs.createReadStream(file).pipe(response)
  })
}

test('query-selected external navigations use the exact API with same-API safe controls', { timeout: 90000 }, async () => {
  const port = await freePort()
  const base = `http://${host}:${port}`
  const server = serve(base)
  await new Promise(resolve => server.listen(port, host, resolve))
  let browser
  try {
    browser = await chromium.launch({ headless: true, chromiumSandbox: true })
    for (const [family, anchor, kind] of cases) {
      for (const variant of ['review', 'fixed']) {
        const context = await browser.newContext()
        const requests = []
        await context.route('https://example.invalid/**', route => {
          requests.push(route.request().url())
          return route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>Local redirect receiver</title>' })
        })
        const page = await context.newPage()
        page.setDefaultTimeout(7000)
        try {
          const route = `/atomic/iast/iast-iast-${family}/${anchor}/${variant}/?mode=external&destination=${encodeURIComponent(selected)}`
          await page.goto(base + route)
          if (kind === 'popup') {
            const popupPromise = page.waitForEvent('popup')
            await page.locator('#run-case').click()
            const popup = await popupPromise
            await popup.waitForLoadState()
            assert.equal(popup.url(), variant === 'review' ? selected : new URL(page.url()).origin + new URL(page.url()).pathname + new URL(page.url()).search + '#safe-route')
          } else if (variant === 'review') {
            await Promise.all([
              page.waitForURL(selected),
              page.locator('#run-case').click()
            ])
          } else {
            await Promise.all([
              page.waitForURL(/#safe-route$/),
              page.locator('#run-case').click()
            ])
            assert.equal(new URL(page.url()).origin, base)
          }
          assert.deepEqual(requests, variant === 'review' ? [selected] : [], `${family}/${anchor}/${variant} cross-origin request`)
        } finally {
          await context.close()
        }
      }
    }
  } finally {
    await browser?.close()
    await new Promise(resolve => server.close(resolve))
  }
})
