import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import { chromium } from 'playwright'

const playgroundRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const host = '127.0.0.1'
const port = 41745
const prefix = '/ptk-playground/'
const origin = `http://${host}:${port}`
const baseUrl = `${origin}${prefix}`
const canonical = JSON.parse(fs.readFileSync(path.join(playgroundRoot, 'catalog/challenges.json'), 'utf8'))
const labTracks = JSON.parse(fs.readFileSync(path.join(playgroundRoot, 'catalog/lab-tracks.json'), 'utf8')).tracks
const missions = JSON.parse(fs.readFileSync(path.join(playgroundRoot, 'catalog/missions.json'), 'utf8')).missions

function contentType(filePath) {
  const extension = path.extname(filePath).toLowerCase()
  if (extension === '.html') return 'text/html; charset=utf-8'
  if (extension === '.css') return 'text/css; charset=utf-8'
  if (extension === '.js' || extension === '.mjs') return 'text/javascript; charset=utf-8'
  if (extension === '.json') return 'application/json; charset=utf-8'
  if (extension === '.svg') return 'image/svg+xml'
  if (extension === '.png') return 'image/png'
  return 'application/octet-stream'
}

function createServer() {
  return http.createServer((request, response) => {
    const url = new URL(request.url, origin)
    if (!url.pathname.startsWith(prefix)) {
      response.writeHead(404)
      response.end('not found')
      return
    }
    let relativePath = decodeURIComponent(url.pathname.slice(prefix.length))
    if (!relativePath || relativePath.endsWith('/')) relativePath += 'index.html'
    const absolutePath = path.resolve(playgroundRoot, relativePath)
    if (!absolutePath.startsWith(`${playgroundRoot}${path.sep}`) || !fs.existsSync(absolutePath) || fs.statSync(absolutePath).isDirectory()) {
      response.writeHead(404)
      response.end('not found')
      return
    }
    response.writeHead(200, { 'content-type': contentType(absolutePath) })
    fs.createReadStream(absolutePath).pipe(response)
  })
}

async function listen(server) {
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, host, resolve)
  })
}

async function close(server) {
  await new Promise((resolve) => server.close(resolve))
}

test('GitHub Pages project subpath loads catalogues, campaigns and direct static targets', async () => {
  const server = createServer()
  await listen(server)
  const browser = await chromium.launch({ headless: true, chromiumSandbox: true })
  try {
    const page = await browser.newPage()
    const errors = []
    const failedLocalResponses = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text())
    })
    page.on('response', (response) => {
      if (response.url().startsWith(baseUrl) && response.status() >= 400) {
        failedLocalResponses.push(`${response.status()} ${response.url()}`)
      }
    })

    for (const pathname of [
      '',
      'play/',
      'explore/',
      'campaigns/',
      'demo/',
      'scanner/',
      'campaigns/support-widget/',
      'campaigns/history-order-router/',
      'campaigns/lazy-route-module/',
      'campaigns/same-origin-child-tab/',
      'targets/support-widget/vulnerable/',
      'targets/support-widget/fixed/',
      'targets/history-order-router/vulnerable/',
      'targets/history-order-router/fixed/',
      'targets/lazy-route-module/vulnerable/',
      'targets/lazy-route-module/fixed/',
      'targets/same-origin-child-tab/vulnerable/',
      'targets/same-origin-child-tab/fixed/',
      'sast/',
      'iast/',
      'passive/'
    ]) {
      const response = await page.goto(`${baseUrl}${pathname}`, { waitUntil: 'networkidle' })
      assert.equal(response.status(), 200, pathname || 'home')
      if (!pathname.startsWith('targets/')) {
        await page.waitForFunction(() => document.documentElement.dataset.catalogStatus === 'ready')
      }
      assert.equal(await page.locator('main').count(), 1, pathname || 'home')
    }

    for (const pathname of ['labs/', 'labs/jwt/', 'labs/xss/', 'labs/sql/', 'labs/access-control/', 'labs/browser-context/']) {
      const response = await page.goto(`${baseUrl}${pathname}`, { waitUntil: 'networkidle' })
      assert.equal(response.status(), 200, pathname)
      await page.waitForFunction(() => document.documentElement.dataset.labStatus === 'ready')
      assert.deepEqual(
        await page.locator('.site-nav a').evaluateAll((links) => links.map((link) => new URL(link.href).pathname)),
        ['/ptk-playground/labs/', '/ptk-playground/play/', '/ptk-playground/explore/'],
        pathname
      )
      assert.equal(await page.locator('nav[aria-label="Breadcrumb"]').count(), 1, pathname)
      assert.equal(await page.locator('.skip-link').count(), 1, pathname)
      if (pathname === 'labs/') {
        assert.deepEqual(await page.locator('[data-lab-track-index] [data-lab-track-id]').evaluateAll((cards) => cards.map((card) => card.dataset.labTrackId)), labTracks.map((track) => track.id))
      } else {
        const track = labTracks.find((entry) => pathname === `labs/${entry.id}/`)
        assert.ok(track, pathname)
        const renderedIds = await page.locator('[data-lab-track-cases] [data-challenge-id]').evaluateAll((cards) => cards.map((card) => card.dataset.challengeId))
        assert.deepEqual(renderedIds.sort(), [...track.challengeIds].sort())
        assert.equal(await page.locator('[data-lab-track-cases] details').count(), track.challengeIds.length)
        assert.equal(await page.locator('[data-lab-track-cases] [data-hosting]').count(), track.challengeIds.length)
        assert.equal(await page.locator('[data-lab-track-cases] a[href*="/labs/"]').count(), 0, `${pathname}: no virtual lab links on static Pages`)
        assert.equal(await page.locator('[data-lab-track-cases] a[href*="localhost"]').count(), 0, `${pathname}: no loopback links on static Pages`)
      }
    }

    const noScript = await browser.newContext({ javaScriptEnabled: false })
    const noScriptPage = await noScript.newPage()
    await noScriptPage.goto(`${baseUrl}labs/jwt/`)
    assert.equal(await noScriptPage.locator('[data-lab-fallback]:visible').count(), 1, 'project-subpath guide links survive disabled JavaScript')
    assert.equal(await noScriptPage.locator('[data-lab-fallback] a[href*="/campaigns/"]').count() > 0, true)
    await noScript.close()

    await page.goto(`${baseUrl}campaigns/`, { waitUntil: 'networkidle' })
    assert.equal(await page.locator('[data-mission-card]').count(), missions.length)
    assert.equal(await page.locator('[data-product-preview]').count(), 3)
    assert.equal(await page.locator('[data-product-preview="saved-workspace"] a').getAttribute('href'), `${baseUrl}campaigns/saved-workspace/`)
    assert.equal(await page.locator('[data-product-preview="session-bound-order-search"] a').count(), 0)
    await page.goto(`${baseUrl}scanner/`, { waitUntil: 'networkidle' })
    assert.equal(await page.locator('[data-scanner-target]').count(), missions.length * 2)
    await page.goto(`${baseUrl}play/`, { waitUntil: 'networkidle' })
    assert.equal(await page.locator('[data-challenge-id]').count(), 3)
    assert.equal(await page.locator('[data-playlist-list] .playlist-option').count(), 8)
    const localDastLinks = page.locator('[data-playlist-challenges]').getByRole('link', { name: 'Run locally', exact: true })
    assert.equal(await localDastLinks.count(), 2)
    assert.equal(
      await localDastLinks.first().getAttribute('href'),
      'https://github.com/ptklabs/ptk-playground#run-the-complete-local-demo-with-docker'
    )
    await page.goto(baseUrl, { waitUntil: 'networkidle' })
    await page.locator('[data-workshop-journey]').click()
    await page.locator('[data-playlist-challenges] [data-challenge-id="on-demand-analytics"]').waitFor()
    assert.equal(new URL(page.url()).searchParams.get('playlist'), 'browser-security-workshop')
    assert.deepEqual(await page.locator('[data-challenge-id]').evaluateAll((cards) => cards.map((card) => card.dataset.challengeId)),
      ['saved-workspace', 'support-widget', 'stored-xss', 'on-demand-analytics'])
    assert.equal(await page.locator('[data-playlist-list] [aria-current="page"]').textContent(), 'Browser code, runtime and dependencies')
    assert.equal(await page.locator('[data-challenge-id="stored-xss"] a[href*="localhost"]').count(), 0)
    await page.goto(`${baseUrl}labs/browser-context/`, { waitUntil: 'networkidle' })
    await page.locator('[data-workshop-journey]').click()
    await page.locator('[data-playlist-challenges] [data-challenge-id="on-demand-analytics"]').waitFor()
    assert.equal(new URL(page.url()).pathname, '/ptk-playground/play/')
    assert.equal(new URL(page.url()).searchParams.get('playlist'), 'browser-security-workshop')
    await page.goto(`${baseUrl}sast/append_child.html`, { waitUntil: 'networkidle' })
    assert.equal(await page.locator('.family-case-card').count(), 4)
    const focusedSastHref = await page.locator('.family-case-card .button').first().getAttribute('href')
    assert.ok(focusedSastHref.startsWith('../atomic/sast/'))
    assert.equal(await page.goto(new URL(focusedSastHref, page.url()).href, { waitUntil: 'networkidle' }).then((response) => response.status()), 200)
    await page.goto(`${baseUrl}iast/iast_dom_clobbering.html`, { waitUntil: 'networkidle' })
    assert.equal(await page.locator('.family-case-card').count(), 2)
    await page.goto(`${baseUrl}explore/`, { waitUntil: 'networkidle' })
    assert.equal(await page.locator('[data-challenge-id]').count(), Math.min(24, canonical.summary.challenges))
    assert.equal(await page.locator('[data-explore-more]:visible').count(), 1)

    // Every canonical card has one hosting label, including later pagination pages.
    while (await page.locator('[data-explore-more]').isVisible()) await page.locator('[data-explore-more]').click()
    const renderedHosting = await page.locator('[data-explore-results] [data-challenge-id]').evaluateAll(cards => cards.map(card => ({
      id: card.dataset.challengeId,
      labels: [...card.querySelectorAll('[data-hosting]')].map(badge => badge.dataset.hosting),
      actionsLast: card.lastElementChild?.classList.contains('card-actions')
    })))
    assert.equal(renderedHosting.length, canonical.challenges.length)
    for (const card of renderedHosting) {
      assert.deepEqual(card.labels, [canonical.challenges.find(challenge => challenge.id === card.id).hosting], card.id)
      assert.equal(card.actionsLast, true, card.id)
    }
    for (const hosting of ['static', 'local-server']) {
      await page.goto(baseUrl + 'explore/?hosting=' + hosting, { waitUntil: 'networkidle' })
      assert.equal(await page.getByLabel('Runs on').inputValue(), hosting)
      while (await page.locator('[data-explore-more]').isVisible()) await page.locator('[data-explore-more]').click()
      const expected = canonical.challenges.filter(challenge => challenge.hosting === hosting)
      assert.equal(await page.locator('[data-explore-results] [data-challenge-id]').count(), expected.length)
      if (hosting === 'local-server') {
        assert.equal(await page.locator('[data-explore-results] a').filter({ hasText: /Open review target|Open repaired control|Open lab/ }).count(), 0)
        assert.equal(await page.locator('[data-explore-results]').getByRole('link', { name: 'Run locally', exact: true }).count(), expected.length)
      } else {
        for (const href of await page.locator('[data-explore-results] .card-actions a').evaluateAll(links => links.map(link => link.href))) {
          assert.ok(href.startsWith(baseUrl), href + ': static links stay under the project subpath')
        }
      }
    }
    await page.getByLabel('Search', { exact: true }).fill('no such playground challenge 123456')
    assert.equal(await page.locator('[data-explore-results] [data-challenge-id]').count(), 0)
    assert.equal(await page.locator('[data-explore-results] .empty-state').textContent(), 'No challenges match these filters.')
    await page.getByLabel('Search', { exact: true }).fill('')
    await page.getByLabel('Runs on').selectOption('static')
    await page.getByLabel('Engine', { exact: true }).selectOption('IAST')
    for (const id of await page.locator('[data-explore-results] [data-challenge-id]').evaluateAll(cards => cards.map(card => card.dataset.challengeId))) {
      assert.ok(canonical.challenges.find(challenge => challenge.id === id).engines.includes('IAST'), id)
    }
    const generatedSast = canonical.challenges.find((challenge) => challenge.id.startsWith('sast.atomic.'))
    assert.ok(generatedSast)
    const generatedPath = generatedSast.targets.review.route.replace(/^\.\//, '')
    assert.equal(await page.goto(`${baseUrl}${generatedPath}`, { waitUntil: 'networkidle' }).then((response) => response.status()), 200)
    assert.equal(await page.locator('[data-variant="review"]').count(), 1)

    const staticPage = await browser.newPage()
    const staticErrors = [], staticFailures = []
    staticPage.on('pageerror', error => staticErrors.push(error.message))
    staticPage.on('response', response => {
      // The DOM XSS proof deliberately loads a missing image to trigger onerror.
      if (response.status() >= 400 && response.url() !== origin + '/targets/xss/dom/missing.png') staticFailures.push(response.status() + ' ' + response.url())
    })
    for (const challenge of canonical.challenges.filter(entry => entry.hosting === 'static' && !entry.id.includes('.atomic.') && entry.kind !== 'advanced-lab')) {
      for (const target of Object.values(challenge.targets)) {
        assert.equal((await staticPage.goto(new URL(target.route.startsWith('./') ? target.route.slice(2) : target.route.slice(1), baseUrl).href)).status(), 200, challenge.id)
      }
    }
    for (const kind of ['dom', 'query-code']) for (const variant of ['vulnerable', 'fixed']) {
      await staticPage.goto(baseUrl + 'targets/xss/' + kind + '/' + variant + '/')
      await staticPage.getByRole('link', { name: 'Run harmless proof' }).click()
      if (variant === 'vulnerable') await staticPage.waitForFunction(() => document.documentElement.dataset.ptkXss === 'executed')
      else {
        await staticPage.waitForLoadState('networkidle')
        assert.equal(await staticPage.evaluate(() => document.documentElement.dataset.ptkXss), undefined)
      }
      const compare = staticPage.getByRole('link', { name: /Repaired control|Review target|Compare repaired route|Compare vulnerable route/ })
      assert.ok((await compare.getAttribute('href')).startsWith('../'))
      await compare.click()
      assert.equal(new URL(staticPage.url()).pathname, prefix + 'targets/xss/' + kind + '/' + (variant === 'fixed' ? 'vulnerable' : 'fixed') + '/')
      await staticPage.getByRole('link', { name: 'Reset', exact: true }).click()
      assert.equal(new URL(staticPage.url()).search, '')
    }
    assert.deepEqual(staticErrors, [])
    assert.deepEqual(staticFailures, [])
    await staticPage.close()
    assert.deepEqual(failedLocalResponses, [])
    assert.deepEqual(errors, [])
  } finally {
    await browser.close()
    await close(server)
  }
})
