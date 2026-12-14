import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { firefox } from 'playwright'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const host = '127.0.0.1'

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
    const type = file.endsWith('.json') ? 'application/json' : file.endsWith('.js') ? 'application/javascript' : 'text/html'
    response.writeHead(200, { 'content-type': type })
    fs.createReadStream(file).pipe(response)
  })
}

test('Firefox response fields reach Element and ShadowRoot setHTMLUnsafe with safe controls', { timeout: 90000 }, async () => {
  const port = await freePort()
  const base = `http://${host}:${port}`
  const server = serve(base)
  await new Promise(resolve => server.listen(port, host, resolve))
  let browser
  try {
    browser = await firefox.launch({ headless: true })
    for (const anchor of ['btn-sethtmlunsafe', 'btn-shadow-sethtmlunsafe']) {
      for (const variant of ['review', 'fixed']) {
        const page = await browser.newPage()
        const requests = []
        page.on('response', response => {
          if (response.url().endsWith('/payload.json')) requests.push({ status: response.status(), url: response.url() })
        })
        try {
          const route = `/atomic/iast/iast-iast-dom-parser-xss/${anchor}/${variant}/?source=response`
          await page.goto(base + route)
          await page.locator('#run-case').click()
          await page.locator('#evidence[data-state="complete"]').waitFor()
          assert.equal(requests.length, 1, `${anchor}/${variant} should fetch one response`)
          assert.equal(requests[0].status, 200)
          const state = await page.evaluate(() => {
            const output = document.querySelector('#output')
            const receiver = output.shadowRoot || output
            return {
              executed: output.dataset.ptkExecuted || null,
              marker: receiver.querySelector('[data-ptk-evidence="runtime"]') !== null,
              constant: receiver.querySelector('[data-ptk-control="constant"]') !== null,
              text: output.textContent
            }
          })
          assert.equal(state.executed, variant === 'review' ? 'true' : null, `${anchor}/${variant} execution`)
          assert.equal(state.marker, variant === 'review', `${anchor}/${variant} markup`)
          assert.equal(state.constant, variant === 'fixed', `${anchor}/${variant} safe sink operand`)
          if (variant === 'fixed') assert.match(state.text, /data-ptk-evidence/, 'same response field remains visible as text')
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
