import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const secret = 'ptk_synthetic_cross_origin_message'

test('exact-origin message pairs deliver only the selected or constant value', { timeout: 60000 }, async () => {
  const server = http.createServer((request, response) => {
    let relative = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname).replace(/^\//, '')
    if (relative.endsWith('/')) relative += 'index.html'
    const file = path.resolve(root, relative)
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      response.writeHead(404).end('not found')
      return
    }
    response.writeHead(200, { 'content-type': file.endsWith('.js') ? 'application/javascript' : 'text/html' })
    fs.createReadStream(file).pipe(response)
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  let browser
  try {
    browser = await chromium.launch({ headless: true, chromiumSandbox: true })
    for (const [family, anchor] of [['postmessage-misuse', 'btn-postmessage-cross'],
      ['session-material-cross-boundary-exfiltration', 'btn-post-cross']]) {
      for (const variant of ['review', 'fixed']) {
        const page = await browser.newPage()
        try {
          await page.goto(`http://localhost:${port}/atomic/iast/iast-iast-${family}/${anchor}/${variant}/?mode=cross-origin&secret=${secret}`)
          await page.locator('#run-case').click()
          await page.locator('#evidence[data-state="complete"]').waitFor({ timeout: 7000 })
          const result = await page.locator('#output').evaluate(element => ({ value: element.textContent,
            receiverOrigin: element.dataset.ptkReceiverOrigin, targetOrigin: element.dataset.ptkTargetOrigin }))
          assert.equal(result.value, variant === 'review' ? secret : 'public-fixture-value')
          assert.equal(result.receiverOrigin, `http://127.0.0.1:${port}`)
          assert.equal(result.targetOrigin, result.receiverOrigin)
          if (family.startsWith('session-material')) {
            assert.equal(await page.evaluate(() => localStorage.getItem('ptkAtomicExactMessageSession')), secret)
          }
        } finally {
          await page.close()
        }
      }
    }
  } finally {
    await browser?.close()
    await new Promise(resolve => server.close(resolve))
  }
})
