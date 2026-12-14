import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import test from 'node:test'
import { chromium } from 'playwright'

const port = 3188
const base = `http://localhost:${port}`
const secret = 'ptk_synthetic_rtc_session'
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))

test('cross-origin RTCDataChannel pairs deliver selected or constant data to the peer frame', { timeout: 90000 }, async () => {
  const server = spawn(process.execPath, ['passive/server.mjs'], { cwd: new URL('..', import.meta.url).pathname,
    env: { ...process.env, PTK_PLAYGROUND_HOST: '127.0.0.1', PTK_PASSIVE_HTTP_PORT: String(port), PTK_PASSIVE_HTTPS_PORT: '3189' },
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
    for (const [family, anchor] of [['realtime-exfiltration', 'btn-rtc'],
      ['session-material-cross-boundary-exfiltration', 'btn-rtc']]) {
      for (const variant of ['review', 'fixed']) {
        const page = await browser.newPage()
        try {
          await page.goto(`${base}/atomic/iast/iast-iast-${family}/${anchor}/${variant}/?mode=cross-origin&secret=${secret}`)
          await page.locator('#run-case').click()
          await page.locator('#evidence[data-state="complete"]').waitFor({ timeout: 15000 })
          assert.equal(await page.locator('#output').textContent(), variant === 'review' ? secret : 'public-fixture-value')
          assert.equal(await page.locator('#output').getAttribute('data-ptk-receiver-origin'), `http://127.0.0.1:${port}`)
          if (family.startsWith('session-material')) {
            assert.equal(await page.evaluate(() => localStorage.getItem('ptkAtomicRtcSession')), secret)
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
