import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import test from 'node:test'
import { chromium } from 'playwright'

const port = 3186
const base = `http://localhost:${port}`
const secret = 'ptk_synthetic_socket_session'
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))

test('cross-origin WebSocket send pairs transmit selected or constant frames', { timeout: 60000 }, async () => {
  const server = spawn(process.execPath, ['passive/server.mjs'], { cwd: new URL('..', import.meta.url).pathname,
    env: { ...process.env, PTK_PLAYGROUND_HOST: '127.0.0.1', PTK_PASSIVE_HTTP_PORT: String(port), PTK_PASSIVE_HTTPS_PORT: '3187' },
    stdio: 'ignore' })
  let browser
  try {
    let ready = false
    for (let attempt = 0; attempt < 100; attempt += 1) {
      if (server.exitCode !== null) throw new Error('Playground server exited before readiness')
      try { if ((await fetch(`http://127.0.0.1:${port}/healthz`)).ok) { ready = true; break } } catch {}
      await pause(100)
    }
    assert.ok(ready, 'Playground server started')
    browser = await chromium.launch({ headless: true, chromiumSandbox: true })
    for (const [family, anchor] of [['realtime-exfiltration', 'btn-ws'],
      ['session-material-cross-boundary-exfiltration', 'btn-ws']]) {
      for (const variant of ['review', 'fixed']) {
        const page = await browser.newPage()
        const cdp = await page.context().newCDPSession(page)
        await cdp.send('Network.enable')
        const sockets = new Map(), frames = []
        cdp.on('Network.webSocketCreated', event => sockets.set(event.requestId, event.url))
        cdp.on('Network.webSocketFrameSent', event => frames.push({ url: sockets.get(event.requestId), value: event.response.payloadData }))
        try {
          await page.goto(`${base}/atomic/iast/iast-iast-${family}/${anchor}/${variant}/?mode=cross-origin&secret=${secret}`)
          await page.locator('#run-case').click()
          await page.locator('#evidence[data-state="complete"]').waitFor({ timeout: 7000 })
          assert.deepEqual(frames, [{ url: `ws://127.0.0.1:${port}/passive/realtime/ws`,
            value: variant === 'review' ? secret : 'public-fixture-value' }])
          assert.equal(await page.locator('#output').textContent(), secret)
          assert.equal(await page.locator('#output').getAttribute('data-ptk-socket-origin'), `ws://127.0.0.1:${port}`)
          if (family.startsWith('session-material')) {
            assert.equal(await page.evaluate(() => localStorage.getItem('ptkAtomicSocketSession')), secret)
          }
        } finally {
          await page.close()
        }
      }
    }
  } finally {
    await browser?.close()
    if (server.exitCode === null) {
      server.kill('SIGTERM')
      await new Promise(resolve => server.once('exit', resolve))
    }
  }
})
