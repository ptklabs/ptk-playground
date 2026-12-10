import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const baseUrl = 'http://127.0.0.1:41758'
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
const read = file => JSON.parse(fs.readFileSync(path.join(repoRoot, file), 'utf8'))
const unsupported = new Map([
  ['sast.atomic.sast-javascript-injection-taint.jsi-crmf', 'CRMF'],
  ['sast.atomic.sast-javascript-injection-taint.jsi-execscript', 'execScript'],
  ['iast.atomic.iast-iast-client-sql-injection.btn-open', 'Web SQL'],
  ['iast.atomic.iast-iast-client-sql-injection.btn-sql', 'Web SQL']
])
const executionKinds = new Set(['eval', 'function-constructor', 'global-eval', 'json-to-eval', 'script-text', 'script-src-assignment', 'javascript-execution', 'storage-execution', 'worker-script'])
const markupKinds = new Set(['inner-html', 'insert-adjacent-html', 'append-contextual-fragment', 'jquery-html', 'dom-xss', 'secondary-source-dom-xss', 'runtime-dom-boundary'])

test('every focused review/control pair has explicit browser outcomes on the actual Node runtime', { timeout: 480000 }, async t => {
  const server = spawn(process.execPath, ['passive/server.mjs'], {
    cwd: repoRoot,
    env: { ...process.env, PTK_PLAYGROUND_HOST: '127.0.0.1', PTK_PASSIVE_HTTP_PORT: '41758', PTK_PASSIVE_HTTPS_PORT: '41759' },
    stdio: ['ignore', 'pipe', 'pipe']
  })
  let serverLog = '', browser
  server.stdout.on('data', b => { serverLog = (serverLog + b).slice(-2000) })
  server.stderr.on('data', b => { serverLog = (serverLog + b).slice(-2000) })
  const rows = []
  try {
    let ready = false
    for (let i = 0; i < 100; i++) {
      if (server.exitCode !== null) throw Error('Fixture runtime exited: ' + serverLog)
      try { if ((await fetch(baseUrl + '/healthz')).ok) { ready = true; break } } catch {}
      await pause(100)
    }
    assert.equal(ready, true, 'actual Node runtime must start')
    browser = await chromium.launch({ headless: true, chromiumSandbox: true })
    const fixtures = ['sast', 'iast'].flatMap(engine => read('catalog/' + engine + '-atomic.json').challenges.map(challenge => ({ engine, challenge })))
    assert.equal(fixtures.length, 275)
    for (const { engine, challenge } of fixtures) for (const [variant, route] of [['review', challenge.reviewRoute], ['fixed', challenge.repairedRoute]]) {
      const identity = engine + ':' + challenge.id + ':' + variant
      const context = await browser.newContext()
      const page = await context.newPage(), errors = [], outside = []
      page.setDefaultTimeout(6000)
      page.on('pageerror', error => errors.push(error.message))
      page.on('dialog', dialog => dialog.dismiss())
      await context.route('**/*', route => {
        const url = new URL(route.request().url())
        if (['http:', 'https:'].includes(url.protocol) && url.origin !== baseUrl) { outside.push(url.origin); return route.abort() }
        return route.continue()
      })
      await context.routeWebSocket('**/*', socket => { const url = new URL(socket.url()); if (url.origin !== baseUrl.replace(/^http/, 'ws')) { outside.push(url.origin); socket.close({ code:1008, reason:'Outside local fixture scope' }); return; } socket.connectToServer(); });
      context.on('page', async child => { if (child !== page) { await child.waitForLoadState('domcontentloaded').catch(() => {}); await child.close().catch(() => {}) } })
      try {
        const response = await page.goto(new URL(route, baseUrl + '/').href, { waitUntil: 'domcontentloaded' })
        assert.equal(response.status(), 200, identity)
        assert.equal(await page.locator('[data-variant="' + variant + '"]').count(), 1, identity)
        const input = await page.locator('#case-input').inputValue()
        const before = page.url()
        await page.locator('#run-case').click({ noWaitAfter: true })
        await page.waitForFunction(previous => {
          return ['complete', 'boundary', 'unsupported', 'permission-required'].includes(document.querySelector('#evidence')?.dataset.state) || location.href !== previous
        }, before, { timeout: 15000 })
        const state = await page.locator('#evidence').getAttribute('data-state')
        const message = await page.locator('#evidence').textContent()
        if (state === 'unsupported') {
          assert.equal(variant, 'review', identity)
          assert.ok(unsupported.has(challenge.id), identity + ': unreviewed unsupported API')
          assert.ok(message.includes(unsupported.get(challenge.id)), identity + ': explicit API requirement missing')
          const capabilityMissing = await page.evaluate(name => name === 'CRMF' ? typeof crypto.generateCRMFRequest !== 'function' : name === 'execScript' ? typeof window.execScript !== 'function' : typeof openDatabase !== 'function', unsupported.get(challenge.id))
          assert.equal(capabilityMissing, true, identity + ': supported operation must not be skipped')
        } else if (state === 'permission-required') {
          assert.equal(variant, 'review', identity)
          assert.equal(challenge.operationKind, 'clipboard-write', identity)
          assert.match(message, /Clipboard permission/, identity)
        } else {
          assert.equal(state, 'complete', identity + ': unexpected failure: ' + message)
          if (variant === 'review' && executionKinds.has(challenge.operationKind)) {
            await page.waitForFunction(() => /PTK (atomic|runtime) evidence/.test(document.querySelector('#output')?.textContent || ''), null, { timeout: 4000 })
          }
          if (challenge.operationKind === 'document-write') {
            await page.waitForFunction(({ variant, input }) => {
              const body = document.querySelector('#preview')?.contentDocument?.body
              return body && (variant === 'review' ? !!body.querySelector('[data-ptk-evidence]') : body.textContent === input)
            }, { variant, input })
          }
          if (markupKinds.has(challenge.operationKind) && input.includes('<strong data-ptk-evidence') && !/inline|onclick|javascript:|navigation/.test(challenge.title.toLowerCase())) {
            if (variant === 'review') await page.waitForFunction(() => !!document.querySelector('#output [data-ptk-evidence]') || !!document.querySelector('#preview')?.contentDocument?.querySelector('[data-ptk-evidence]'))
            else assert.equal(await page.locator('#output').textContent(), input, identity + ': repaired value must remain literal')
          }
          if (challenge.id.endsWith('.btn-dompurify')) {
            assert.equal(await page.evaluate(() => DOMPurify.version), '3.4.17', identity + ': real pinned library');
            const proof = page.locator('#output strong[data-ptk-evidence]');
            assert.equal(await proof.count(), 1, identity);
            assert.equal((await proof.getAttribute('onclick')) !== null, variant === 'review', identity + ': permissive versus default configuration');
            await proof.click();
            assert.equal(await page.locator('#output').getAttribute('data-ptk-sanitizer-executed'), variant === 'review' ? 'true' : null, identity + ': actual handler execution contrast');
          }
          if (variant === 'review' && challenge.id.endsWith('.btn-rtc')) {
            assert.equal(await page.locator('#output').textContent(), input, identity + ': real peer message must arrive')
            assert.match(message, /received through loopback RTCDataChannel/, identity)
          }
        }
        await pause(120)
        assert.deepEqual(errors, [], identity + ': browser exception/unhandled rejection')
        assert.deepEqual(outside, [], identity + ': external network attempt')
        assert.equal(new URL(page.url()).origin, baseUrl, identity)
        rows.push({ id: challenge.id, engine, variant, state, message })
        if (process.env.PTK_LAB_AUDIT_REPORT && rows.length % 50 === 0) fs.writeFileSync(process.env.PTK_LAB_AUDIT_REPORT + '.progress.json', JSON.stringify({ status: 'RUNNING', rows }, null, 2) + '\n')
      } catch (error) {
        rows.push({ id: challenge.id, engine, variant, state: 'FAIL', message: error.message })
        throw new Error(identity + ': ' + error.message, { cause: error })
      } finally { await context.close() }
    }
    t.diagnostic(JSON.stringify({ actions: rows.length, complete: rows.filter(r => r.state === 'complete').length, unsupported: rows.filter(r => r.state === 'unsupported').length, permissionRequired: rows.filter(r => r.state === 'permission-required').length, nativePtkQualification: 'NOT_RUN' }))
  } finally {
    if (process.env.PTK_LAB_AUDIT_REPORT) fs.writeFileSync(process.env.PTK_LAB_AUDIT_REPORT, JSON.stringify({ browser: browser?.version(), rows, functionalOnly: true, nativePtk: 'NOT_RUN' }, null, 2) + '\n', { flag: 'wx' })
    if (browser) await browser.close()
    if (server.exitCode === null && server.signalCode === null) {
      const exited = new Promise(resolve => server.once('exit', resolve))
      server.kill('SIGTERM')
      await Promise.race([exited, pause(3000)])
      if (server.exitCode === null && server.signalCode === null) server.kill('SIGKILL')
    }
  }
})
