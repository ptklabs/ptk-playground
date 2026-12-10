import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const origin = 'http://localhost:3080'
const senderOrigin = 'http://127.0.0.1:3080'
const external = Object.hasOwn(process.env, 'PTK_PLAYGROUND_TEST_ORIGIN')
if (external) assert.equal(process.env.PTK_PLAYGROUND_TEST_ORIGIN, origin, 'external workshop runtime must be exactly http://localhost:3080')
const ids = ['saved-workspace', 'support-widget', 'stored-xss', 'on-demand-analytics']
const playlist = `${origin}/play/?playlist=browser-security-workshop`

function waitForRuntime(child) {
  return new Promise((resolve, reject) => {
    let output = ''; let errors = ''
    const timer = setTimeout(() => reject(new Error(`workshop runtime readiness timeout: ${errors}`)), 10000)
    const fail = (error) => { clearTimeout(timer); reject(error) }
    child.once('error', fail)
    child.once('exit', (code) => fail(new Error(`workshop runtime exited (${code}): ${errors}`)))
    child.stderr.on('data', (chunk) => { errors = (errors + chunk).slice(-4000) })
    child.stdout.on('data', (chunk) => {
      output = (output + chunk).slice(-4000)
      if (output.includes('HTTP ready on http://localhost:3080/') && output.includes('HTTPS ready on https://localhost:3443/')) {
        clearTimeout(timer); resolve()
      }
    })
  })
}

async function stopRuntime(child) {
  if (!child || child.exitCode !== null) return
  child.kill('SIGTERM')
  await new Promise((resolve) => {
    const timer = setTimeout(() => { child.kill('SIGKILL'); resolve() }, 2000)
    child.once('exit', () => { clearTimeout(timer); resolve() })
  })
}

async function guide(page, id) {
  await page.goto(playlist, { waitUntil: 'networkidle' })
  await page.waitForFunction(() => document.documentElement.dataset.catalogStatus === 'ready')
  await page.locator(`[data-challenge-id="${id}"] a[href="${origin}/campaigns/${id}/"]`).click()
  await page.waitForURL(`${origin}/campaigns/${id}/`)
  await page.waitForFunction((expected) => document.body.dataset.missionId === expected && document.documentElement.dataset.catalogStatus === 'ready', id)
  await page.locator('[data-mission-mode="scanner"]').click()
  await page.waitForFunction(() => document.querySelector('[data-mission-mode="scanner"]')?.getAttribute('aria-pressed') === 'true')
  for (const variant of ['vulnerable', 'fixed']) {
    assert.equal(await page.locator(`[data-scanner-targets] a[href="${origin}/targets/${id}/${variant}/"]`).count(), 1)
  }
}

async function openTarget(page, id, variant) {
  const popup = page.context().waitForEvent('page')
  await page.locator(`[data-scanner-targets] a[href="${origin}/targets/${id}/${variant}/"]`).click()
  const target = await popup
  await target.waitForLoadState('networkidle')
  assert.equal(target.url(), `${origin}/targets/${id}/${variant}/`)
  return target
}

async function clickApi(page, selector, endpoint) {
  // Read only the request caused by the visible click; never seed/fetch via the harness.
  const response = page.waitForResponse((item) => item.url() === `${origin}${endpoint}` && item.request().resourceType() === 'fetch')
  await page.locator(selector).click()
  const result = await response
  assert.equal(result.status(), 200)
  return result.json()
}

async function login(page, identity) {
  await page.locator('#actor').selectOption(identity)
  assert.equal((await clickApi(page, '#login', '/api/labs/session')).identity, identity)
  await page.waitForFunction((name) => {
    try { return JSON.parse(document.querySelector('#result').textContent).identity === name } catch { return false }
  }, identity)
}

test('Four-case browser security workshop preserves its visible fixture journey and repaired controls (not native PTK qualification)', { timeout: 180000 }, async () => {
  let child; let browser
  try {
    if (!external) {
      child = spawn(process.execPath, ['passive/server.mjs'], {
        cwd: root,
        env: { ...process.env, PTK_PLAYGROUND_HOST: '127.0.0.1', PTK_PASSIVE_HTTP_PORT: '3080', PTK_PASSIVE_HTTPS_PORT: '3443' },
        stdio: ['ignore', 'pipe', 'pipe']
      })
      await waitForRuntime(child)
    }
    // External mode deliberately never starts or substitutes a local server.
    browser = await chromium.launch({ headless: true, chromiumSandbox: true })
    const errors = []; const externalRequests = []
    const newContext = async () => {
      const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
      context.on('page', (page) => page.on('pageerror', (error) => errors.push(error.message)))
      context.on('request', (request) => {
        const url = new URL(request.url())
        if (['http:', 'https:'].includes(url.protocol) && ![origin, senderOrigin].includes(url.origin)) externalRequests.push(request.url())
      })
      return context
    }
    const context = await newContext()
    const page = await context.newPage()
    await page.goto(origin, { waitUntil: 'networkidle' })
    await page.locator('[data-workshop-journey]').click()
    await page.waitForURL(playlist)
    await page.locator('[data-playlist-challenges] [data-challenge-id="on-demand-analytics"]').waitFor()
    assert.deepEqual(await page.locator('[data-playlist-challenges] [data-challenge-id]').evaluateAll((cards) => cards.map((card) => card.dataset.challengeId)), ids)

    await guide(page, 'saved-workspace')
    for (const variant of ['vulnerable', 'fixed']) {
      const target = await openTarget(page, 'saved-workspace', variant)
      for (const announcement of ['Ordinary workshop update', '<strong data-workspace-marker="true">Quarterly review is ready</strong>']) {
        await target.locator('#workspace-announcement').fill(announcement)
        await Promise.all([target.waitForURL(`${origin}/targets/saved-workspace/${variant}/dashboard.html`), target.locator('#save-announcement').click()])
        assert.equal(await target.locator('#announcement-preview').textContent(), variant === 'vulnerable' && announcement.startsWith('<') ? 'Quarterly review is ready' : announcement)
        assert.equal(await target.locator('#announcement-preview strong').count(), variant === 'vulnerable' && announcement.startsWith('<') ? 1 : 0)
        await target.locator('#clear-announcement').click()
        await target.waitForURL(`${origin}/targets/saved-workspace/${variant}/`)
        const key = variant === 'vulnerable' ? 'ptk_saved_workspace_announcement_review' : 'ptk_saved_workspace_announcement_control'
        assert.equal(await target.evaluate((name) => localStorage.getItem(name), key), null, 'visible clear restores empty saved state')
      }
      await target.close()
    }

    await guide(page, 'support-widget')
    await page.goto(`${origin}/labs/support-widget/`, { waitUntil: 'networkidle' })
    await page.locator('[data-support-sender-link]').click()
    await page.waitForURL(`${senderOrigin}/labs/support-widget/`)
    for (const variant of ['vulnerable', 'fixed']) {
      const popup = page.context().waitForEvent('page')
      await page.locator(`[data-support-open="${variant}"]`).click()
      const target = await popup
      await target.waitForLoadState('networkidle')
      assert.equal(target.url(), `${origin}/targets/support-widget/${variant}/`)
      assert.equal(await target.locator('#support-thread strong').count(), 0, 'open does not send')
      // Passive observer records the real message sent by the public sender UI.
      await target.evaluate(() => window.addEventListener('message', (event) => { window.supportObservedOrigin = event.origin }, { once: true }))
      await page.locator('[data-support-send]').click()
      await target.waitForFunction(() => Boolean(window.supportObservedOrigin))
      assert.equal(await target.evaluate(() => window.supportObservedOrigin), senderOrigin)
      if (variant === 'vulnerable') {
        await target.waitForFunction(() => document.querySelector('#support-thread strong[data-support-proof="true"]'))
        assert.equal(await target.locator('#support-thread').textContent(), 'Support request received')
      } else {
        assert.equal(await target.locator('#support-thread strong').count(), 0)
        assert.equal(await target.locator('#support-status').textContent(), 'Waiting for repaired evidence…')
        await target.locator('#send-support-message').click()
        await target.waitForFunction(() => document.getElementById('support-status')?.textContent === 'WIDGET-SAFE-RENDER')
        assert.equal(await target.locator('#support-thread').textContent(), '<strong data-support-proof="true">Support request received</strong>')
      }
      await target.close()
    }

    await guide(page, 'stored-xss')
    const authorContext = await newContext()
    const authorGuide = await authorContext.newPage()
    await guide(authorGuide, 'stored-xss')
    const author = await openTarget(authorGuide, 'stored-xss', 'vulnerable')
    const viewer = await openTarget(page, 'stored-xss', 'vulnerable')
    await login(author, 'alice'); await login(viewer, 'bob')
    await author.locator('#message').fill('Hello Bob')
    assert.equal((await clickApi(author, '#save', '/api/labs/stored-xss/messages')).code, 'MESSAGE_SAVED')
    assert.equal((await clickApi(viewer, '#load', '/api/labs/stored-xss/messages')).message, 'Hello Bob')
    await viewer.waitForFunction(() => document.getElementById('preview')?.textContent === 'Hello Bob')
    const proof = '<img src=x onerror="document.documentElement.dataset.storedXss=\'executed\'">'
    await author.locator('#message').fill(proof)
    await clickApi(author, '#save', '/api/labs/stored-xss/messages')
    await clickApi(viewer, '#load', '/api/labs/stored-xss/messages')
    await viewer.waitForFunction(() => document.documentElement.dataset.storedXss === 'executed')
    const fixedContext = await newContext()
    const fixedGuide = await fixedContext.newPage()
    await guide(fixedGuide, 'stored-xss')
    const fixed = await openTarget(fixedGuide, 'stored-xss', 'fixed')
    await login(fixed, 'bob')
    await clickApi(fixed, '#load', '/api/labs/stored-xss/messages')
    await fixed.waitForFunction((value) => document.getElementById('preview')?.textContent === value, proof)
    assert.equal(await fixed.locator('#preview img').count(), 0)
    assert.equal(await fixed.evaluate(() => document.documentElement.dataset.storedXss), undefined)
    await author.locator('#message').fill('Hello Bob')
    await clickApi(author, '#save', '/api/labs/stored-xss/messages')
    await fixedContext.close(); await authorContext.close(); await viewer.close()

    await guide(page, 'on-demand-analytics')
    for (const variant of ['vulnerable', 'fixed']) {
      const target = await openTarget(page, 'on-demand-analytics', variant)
      const version = variant === 'vulnerable' ? '3.4.1' : '3.7.1'
      for (let repeat = 0; repeat < 2; repeat += 1) {
        assert.deepEqual(await target.evaluate(() => performance.getEntriesByType('resource').filter((item) => /jquery-3\.(?:4\.1|7\.1)\.min\.js/.test(item.name)).map((item) => item.name)), [])
        assert.equal(await target.evaluate(() => window.jQuery?.fn?.jquery || null), null)
        await target.locator('#load-analytics').click()
        await target.waitForFunction(({ expected, status }) => window.jQuery?.fn?.jquery === expected && document.getElementById('analytics-status')?.textContent === status, { expected: version, status: variant === 'vulnerable' ? 'ANALYTICS-DEPENDENCY-LOADED' : 'ANALYTICS-DEPENDENCY-REVIEWED' })
        assert.equal(await target.locator('#analytics-summary').textContent(), 'Three completed orders · £148.50 total')
        assert.deepEqual(await target.evaluate(() => performance.getEntriesByType('resource').filter((item) => /jquery-3\.(?:4\.1|7\.1)\.min\.js/.test(item.name)).map((item) => item.name)), [`${origin}/assets/vendor/jquery/jquery-${version}.min.js`])
        await target.reload({ waitUntil: 'networkidle' })
        assert.equal(await target.locator('#analytics-summary').textContent(), 'Analytics tools have not been loaded.')
        assert.equal(await target.evaluate(() => window.jQuery?.fn?.jquery || null), null, 'reload resets the action-loaded feature')
      }
      await target.close()
    }
    assert.deepEqual(externalRequests, [])
    assert.deepEqual(errors, [])
    await context.close()
  } finally {
    await browser?.close()
    await stopRuntime(child)
  }
})
