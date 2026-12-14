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
const selected = 'ptk_synthetic_socket_route'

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

test('query controls the external WebSocket URL while safe control uses a local URL', { timeout: 30000 }, async () => {
  const port = await freePort()
  const base = `http://${host}:${port}`
  const server = serve(base)
  await new Promise(resolve => server.listen(port, host, resolve))
  let browser
  try {
    browser = await chromium.launch({ headless: true, chromiumSandbox: true })
    for (const variant of ['review', 'fixed']) {
      const page = await browser.newPage()
      page.setDefaultTimeout(7000)
      try {
        const route = `/atomic/iast/iast-iast-websocket-url-poisoning/btn-open/${variant}/?mode=external&url=${selected}`
        await page.goto(base + route)
        const cdp = await page.context().newCDPSession(page)
        await cdp.send('Network.enable')
        const socketSeen = new Promise(resolve => cdp.once('Network.webSocketCreated', resolve))
        await page.locator('#run-case').click()
        const socket = await socketSeen
        await page.locator('#evidence[data-state="complete"]').waitFor()
        assert.equal(socket.url, variant === 'review'
          ? `wss://example.invalid/ptk-websocket-fixture?selected=${selected}`
          : `ws://${host}:${port}/passive/realtime/ws`)
        assert.equal(await page.locator('#output').textContent(), selected)
        await cdp.detach()
      } finally {
        await page.close()
      }
    }
  } finally {
    await browser?.close()
    await new Promise(resolve => server.close(resolve))
  }
})
