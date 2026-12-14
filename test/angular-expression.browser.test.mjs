import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import test from 'node:test'
import { chromium } from 'playwright'

const base = 'http://127.0.0.1:41768'
const route = '/atomic/iast/iast-iast-angularjs-expression-minimal/parse-expression/'

test('AngularJS expression sources preserve the read on both sides of each pair', { timeout: 120000 }, async () => {
  const server = spawn(process.execPath, ['passive/server.mjs'], {
    env: { ...process.env, PTK_PLAYGROUND_HOST: '127.0.0.1', PTK_PASSIVE_HTTP_PORT: '41768', PTK_PASSIVE_HTTPS_PORT: '41769' },
    stdio: 'ignore'
  })
  let browser
  try {
    let ready = false
    for (let attempt = 0; attempt < 80; attempt++) {
      try { ready = (await fetch(base + '/healthz')).ok } catch {}
      if (ready) break
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    assert.ok(ready, 'local fixture server must start')
    browser = await chromium.launch({ headless: true, chromiumSandbox: true })
    for (const source of ['form', 'cookie', 'localStorage', 'postMessage']) {
      for (const variant of ['review', 'fixed']) {
        const page = await browser.newPage()
        await page.addInitScript(() => {
          window.ptkFixtureFunctionCalls = []
          window.Function = new Proxy(Function, {
            apply(target, thisArg, args) { window.ptkFixtureFunctionCalls.push(args.map(String).join(' ')); return Reflect.apply(target, thisArg, args) },
            construct(target, args, newTarget) { window.ptkFixtureFunctionCalls.push(args.map(String).join(' ')); return Reflect.construct(target, args, newTarget) }
          })
        })
        const failures = []
        page.on('pageerror', error => failures.push(error.message))
        page.on('response', response => { if (response.status() >= 400) failures.push(`${response.status()} ${response.url()}`) })
        try {
          await page.goto(`${base}${route}${variant}/?source=${source}&value=mark()`, { waitUntil: 'load' })
          await page.locator('#run-case').click()
          await page.locator('#evidence[data-state="complete"]').waitFor({ timeout: 5000 }).catch(async () => {
          const state = await page.evaluate(() => ({ evidence: document.querySelector('#evidence')?.outerHTML, angular: typeof window.angular, injector: !!window.angular?.element(document.documentElement).injector(), page: location.href }))
            throw new Error(`${source} ${variant} did not complete: ${JSON.stringify({ state, failures })}`)
          })
          const observed = await page.locator('#output').evaluate(node => ({ text: node.textContent, executed: node.dataset.ptkExecuted === 'true' }))
          assert.equal(observed.text, '3', `${source} ${variant} result`)
          assert.equal(observed.executed, variant === 'review', `${source} ${variant} code handling`)
          if (source === 'form') {
            const functionCalls = await page.evaluate(() => window.ptkFixtureFunctionCalls)
            assert.ok(functionCalls.some(body => body.includes(variant === 'review' ? 'mark' : 'value')), `${variant} expression reached Function compilation`)
            if (variant === 'fixed') assert.ok(functionCalls.every(body => !body.includes('mark')), 'selected expression was not compiled on repair')
          }
          if (source === 'cookie') assert.match(await page.context().cookies().then(cookies => cookies.find(cookie => cookie.name === 'ptkAngularExpr')?.value || ''), /mark/)
          if (source === 'localStorage') assert.equal(await page.evaluate(() => localStorage.getItem('ptkAngularExpr')), 'mark()')
        } finally { await page.close() }
      }
    }
  } finally {
    await browser?.close()
    server.kill('SIGTERM')
  }
})
