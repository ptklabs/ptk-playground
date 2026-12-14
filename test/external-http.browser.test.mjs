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
const secret = 'ptk_synthetic_secret_for_request'
const cases = [
  ['client-http-exfiltration', 'btn-beacon', 'body', 'POST'],
  ['client-http-exfiltration', 'btn-fetch-body', 'body', 'POST'],
  ['client-http-exfiltration', 'btn-fetch-headers', 'header', 'GET'],
  ['client-http-exfiltration', 'btn-fetch-url', 'url', 'GET'],
  ['client-http-exfiltration', 'btn-image', 'url', 'GET'],
  ['client-http-exfiltration', 'btn-xhr', 'url', 'GET'],
  ['client-http-exfiltration', 'btn-xhr', 'header', 'GET'],
  ['client-http-exfiltration', 'btn-xhr', 'body', 'POST'],
  ['session-material-cross-boundary-exfiltration', 'btn-beacon', 'body', 'POST'],
  ['session-material-cross-boundary-exfiltration', 'btn-fetch-header', 'header', 'GET'],
  ['session-material-cross-boundary-exfiltration', 'btn-image', 'url', 'GET'],
  ['session-material-cross-boundary-exfiltration', 'btn-xhr-header', 'header', 'GET']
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

test('external request slots transfer synthetic data and safe controls transfer constants', { timeout: 90000 }, async () => {
  const port = await freePort()
  const base = `http://${host}:${port}`
  const server = serve(base)
  await new Promise(resolve => server.listen(port, host, resolve))
  let browser
  try {
    browser = await chromium.launch({ headless: true, chromiumSandbox: true })
    for (const [family, anchor, slot, method] of cases) {
      for (const variant of ['review', 'fixed']) {
        const context = await browser.newContext()
        const requests = []
        await context.route('https://example.invalid/**', route => {
          const request = route.request()
          requests.push({ method: request.method(), url: request.url(), headers: request.headers(), body: request.postData() })
          return route.fulfill({ status: 200, contentType: anchor === 'btn-image' ? 'image/png' : 'text/plain',
            headers: { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': 'x-ptk-value' }, body: '' })
        })
        const page = await context.newPage()
        page.setDefaultTimeout(7000)
        try {
          const route = `/atomic/iast/iast-iast-${family}/${anchor}/${variant}/?mode=external&secret=${secret}&slot=${slot}`
          await page.goto(base + route)
          const requestSeen = page.waitForResponse(response => response.url().startsWith('https://example.invalid/') && response.request().method() !== 'OPTIONS')
          await page.locator('#run-case').click()
          await requestSeen
          await page.locator('#evidence[data-state="complete"]').waitFor()
          const actual = requests.filter(request => request.method !== 'OPTIONS')
          assert.equal(actual.length, 1, `${anchor}/${slot}/${variant} sent one request`)
          assert.equal(actual[0].method, method)
          const outbound = variant === 'review' ? secret : 'public-fixture-value'
          if (slot === 'url') assert.equal(new URL(actual[0].url).searchParams.get('value'), outbound)
          if (slot === 'header') assert.equal(actual[0].headers['x-ptk-value'], outbound)
          if (slot === 'body') assert.equal(actual[0].body, outbound)
          assert.equal(await page.locator('#output').textContent(), secret, 'the same selected input was read')
          if (family.startsWith('session-material')) {
            assert.equal(await page.evaluate(() => localStorage.getItem('ptkAtomicSessionForExternalRequest')), secret, 'the exact storage slot was read')
          }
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
