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
  ['iast.atomic.iast-iast-client-sql-injection.btn-sql', 'Web SQL'],
  ['iast.atomic.iast-iast-dom-parser-xss.btn-sethtmlunsafe', 'Element.setHTMLUnsafe'],
  ['iast.atomic.iast-iast-dom-parser-xss.btn-shadow-sethtmlunsafe', 'ShadowRoot.setHTMLUnsafe']
])
const executionKinds = new Set(['eval', 'function-constructor', 'global-eval', 'json-to-eval', 'script-text', 'script-src-assignment', 'javascript-execution', 'storage-execution', 'worker-script'])
const markupKinds = new Set(['inner-html', 'insert-adjacent-html', 'append-contextual-fragment', 'jquery-html', 'dom-xss', 'secondary-source-dom-xss', 'runtime-dom-boundary'])
const domXssCases = new Set(['innerhtml', 'outerhtml', 'insertadjacenthtml', 'documentwrite', 'appendchild', 'inlineevent'].map(anchor => `iast.atomic.iast-iast-dom-xss.${anchor}`))
const secondaryDomXssCases = new Set(['btn-inner', 'btn-outer', 'btn-adjacent', 'btn-write', 'btn-mutation', 'btn-inline', 'btn-srcdoc'].map(anchor => `iast.atomic.iast-iast-dom-xss-secondary-sources.${anchor}`))
const responseDomCases = new Set(['btn-outer', 'btn-adjacent', 'btn-write', 'btn-mutation', 'btn-parser', 'btn-fragment'].map(anchor => `iast.atomic.iast-iast-response-field-reachability.${anchor}`))
const blobObjectUrlCases = new Set(['btn-iframe-url', 'btn-script-url', 'btn-window-url', 'btn-worker-url'].map(anchor => `iast.atomic.iast-iast-blob-object-url-execution.${anchor}`))
const storageTokenCases = new Map([
  ['btn-local', 'localStorage'],
  ['btn-session', 'sessionStorage'],
  ['btn-cookie', 'cookie']
].map(([anchor, storage]) => [`iast.atomic.iast-iast-storage-token-leaks.${anchor}`, storage]))
const debugLogCases = new Map([
  ['btn-log', 'log'],
  ['btn-error', 'error']
].map(([anchor, method]) => [`iast.atomic.iast-iast-debug-logging-leaks.${anchor}`, method]))
const policyCases = new Map([
  ['btn-dompurify', '<strong data-ptk-evidence="policy" onclick="document.querySelector(\'#output\').dataset.ptkSanitizerExecuted=\'true\'">PTK runtime evidence</strong>'],
  ['btn-create-html', '<img data-ptk-evidence="policy" src="data:image/png,invalid" onerror="document.querySelector(\'#output\').dataset.ptkExecuted=\'true\'">'],
  ['btn-create-script', "document.querySelector('#output').dataset.ptkExecuted='true'"],
  ['btn-create-script-url', './case-script.js']
].map(([anchor, value]) => [`iast.atomic.iast-iast-trusted-types-and-sanitizer-misuse.${anchor}`, value]))
const xpathCaseId = 'iast.atomic.iast-iast-xpath-injection.btn-evaluate'
const xpathExpression = "//*[@id='ptk-fixture-private-note']"
const clobberCaseId = 'iast.atomic.iast-iast-dom-clobbering.btn-anchor'
const clobberDestination = 'https://example.invalid/fixture-destination'
const inboundCases = new Set(['btn-broadcast-innerhtml', 'btn-broadcast-window', 'btn-port-eval', 'btn-port-formaction', 'btn-worker-action']
  .map(anchor => `iast.atomic.iast-iast-inbound-channel-trust.${anchor}`))
const storageRequestCases = new Set(['btn-fetch-url', 'btn-xhr-url']
  .map(anchor => `iast.atomic.iast-iast-storage-backed-request-reuse.${anchor}`))
const responseFormCases = new Set(['btn-action', 'btn-action-js', 'btn-formaction', 'btn-formaction-js']
  .map(anchor => `iast.atomic.iast-iast-response-field-reachability.${anchor}`))
const routeControlledCases = new Set(['btn-nav', 'btn-push', 'btn-replace']
  .map(anchor => `iast.atomic.iast-iast-route-controlled-navigation.${anchor}`))
const formHijackCases = new Set(['btn-action', 'btn-formaction']
  .map(anchor => `iast.atomic.iast-iast-form-submission-hijack.${anchor}`))
const formSubmitCases = new Set(['btn-submit', 'btn-request-submit']
  .map(anchor => `iast.atomic.iast-iast-form-submit-csrf.${anchor}`))
const clipboardCaseId = 'iast.atomic.iast-iast-clipboard-exfiltration.btn-clipboard'
const clipboardSecret = 'ptk_demo_secret_from_query'
const fileReaderCases = new Set(['btn-arraybuffer', 'btn-dataurl', 'btn-text']
  .map(anchor => `iast.atomic.iast-iast-file-reader-sensitive-flows.${anchor}`))
const fileReaderMarkup = '<img data-ptk-evidence="file-reader" src="data:image/png,invalid" onerror="document.querySelector(\'#output\').dataset.ptkExecuted=\'true\'">'
const persistentCases = new Set(['btn-cache-put', 'btn-cache-fetch', 'btn-idb-put', 'btn-idb-eval']
  .map(anchor => `iast.atomic.iast-iast-indexeddb-cache-storage.${anchor}`))
const persistentToken = 'ptk_demo_session_token_from_query'
const persistentCode = "document.querySelector('#output').dataset.ptkExecuted='true'"
const jsonParseCaseId = 'iast.atomic.iast-iast-client-json-parsing.btn-parse'
const jsonParsePayload = '{"name":"PTK runtime evidence","__proto__":{"ptkMarker":"selected"}}'
const blobWorkerCaseId = 'iast.atomic.iast-iast-blob-object-url-execution.btn-worker-url'
const blobWorkerCode = "postMessage('PTK runtime evidence')"
const frameNavigationCases = new Set([
  'iast.atomic.iast-iast-dom-url-navigation.btn-attr-src',
  'iast.atomic.iast-iast-iframe-navigation.btn-src'
])
const locationNavigationCases = new Set(['btn-assign', 'btn-href', 'btn-replace']
  .map(anchor => `iast.atomic.iast-iast-dom-url-navigation.${anchor}`))
const locationSelectedRoute = 'ptk-selected-location-route'
const windowOpenCaseId = 'iast.atomic.iast-iast-open-redirect.btn-open'
const popupMarkerCases = new Set([
  'iast.atomic.iast-iast-blob-object-url-execution.btn-window-url',
  'iast.atomic.iast-iast-inbound-channel-trust.btn-broadcast-window'
])
const javascriptHrefCaseId = 'iast.atomic.iast-iast-runtime.button-3-javascript-url'
const javascriptHrefCode = "void(document.querySelector('#output').dataset.ptkExecuted='true')"
const formJavascriptCases = new Set(['btn-js-action', 'btn-js-formaction']
  .map(anchor => `iast.atomic.iast-iast-form-submission-hijack.${anchor}`))
const formJavascriptCode = "void(parent.document.querySelector('#output').dataset.ptkExecuted='true')"
const wildcardMessageCases = new Set([
  'iast.atomic.iast-iast-postmessage-misuse.btn-postmessage',
  'iast.atomic.iast-iast-session-material-cross-boundary-exfiltration.btn-post-star'
])
const outboundChannelCases = new Set([
  'iast.atomic.iast-iast-web-messaging-channels.btn-broadcast',
  'iast.atomic.iast-iast-web-messaging-channels.btn-port'
])
const syntheticMessageSecret = 'ptk_synthetic_message_secret'
const serviceWorkerCaseId = 'iast.atomic.iast-iast-worker-script-loading.btn-sw'
const workerImportCaseId = 'iast.atomic.iast-iast-worker-script-loading.btn-worker'
const selectedRoute = 'ptk-selected-route'
const formHijackDestination = 'https://example.invalid/fixture-form-receiver'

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
    assert.equal(fixtures.length, 279)
    const selectedIds = (process.env.PTK_LAB_AUDIT_CASE_IDS || '').split(',').map(id => id.trim()).filter(Boolean)
    const selected = selectedIds.length ? fixtures.filter(({ challenge }) => selectedIds.includes(challenge.id)) : fixtures
    if (selectedIds.length) assert.equal(selected.length, selectedIds.length, 'every requested focused case must exist')
    for (const { engine, challenge } of selected) for (const [variant, route] of [['review', challenge.reviewRoute], ['fixed', challenge.repairedRoute]]) {
      const identity = engine + ':' + challenge.id + ':' + variant
      const context = await browser.newContext()
      if (challenge.id === clipboardCaseId) await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: baseUrl })
      const page = await context.newPage(), errors = [], outside = [], consoleMessages = [], requests = [], openedPages = []
      page.setDefaultTimeout(6000)
      page.on('pageerror', error => errors.push(error.message))
      page.on('console', message => consoleMessages.push({ type: message.type(), text: message.text() }))
      page.on('request', request => requests.push({ url: request.url(), method: request.method() }))
      page.on('dialog', dialog => dialog.dismiss())
      await context.route('**/*', route => {
        const url = new URL(route.request().url())
        if (['http:', 'https:'].includes(url.protocol) && url.origin !== baseUrl) { outside.push(url.origin); return route.abort() }
        return route.continue()
      })
      await context.routeWebSocket('**/*', socket => { const url = new URL(socket.url()); if (url.origin !== baseUrl.replace(/^http/, 'ws')) { outside.push(url.origin); socket.close({ code:1008, reason:'Outside local fixture scope' }); return; } socket.connectToServer(); });
      context.on('page', async child => { if (child !== page) { child.on('pageerror', error => errors.push(error.message)); if (challenge.id === windowOpenCaseId) openedPages.push(child); await child.waitForLoadState('domcontentloaded', { timeout: 1500 }).catch(() => {}); if (challenge.id !== windowOpenCaseId && !popupMarkerCases.has(challenge.id)) await child.close().catch(() => {}) } })
      try {
        const targetUrl = new URL(route, baseUrl + '/')
        const domXssPayload = challenge.id.endsWith('.inlineevent')
          ? "document.querySelector('#output').dataset.ptkExecuted='true'"
          : '<img data-ptk-evidence="query" src="data:image/png,invalid" onerror="parent.document.querySelector(\'#output\').dataset.ptkExecuted=\'true\'">'
        if (domXssCases.has(challenge.id)) targetUrl.searchParams.set('value', domXssPayload)
        if (storageTokenCases.has(challenge.id)) targetUrl.searchParams.set('token', 'ptk_demo_session_token_from_query')
        if (debugLogCases.has(challenge.id)) targetUrl.searchParams.set('secret', 'ptk_demo_session_token_from_query')
        if (policyCases.has(challenge.id)) targetUrl.searchParams.set('value', policyCases.get(challenge.id))
        if (challenge.id === xpathCaseId) targetUrl.searchParams.set('expr', xpathExpression)
        if (challenge.id === clobberCaseId) targetUrl.searchParams.set('destination', clobberDestination)
        if (routeControlledCases.has(challenge.id)) targetUrl.hash = `route=${selectedRoute}`
        if (formHijackCases.has(challenge.id)) targetUrl.searchParams.set('destination', formHijackDestination)
        if (formSubmitCases.has(challenge.id)) targetUrl.searchParams.set('destination', new URL('./?fixture=selected-target', targetUrl).href)
        if (challenge.id === clipboardCaseId) targetUrl.searchParams.set('secret', clipboardSecret)
        if (fileReaderCases.has(challenge.id)) targetUrl.searchParams.set('value', fileReaderMarkup)
        if (persistentCases.has(challenge.id)) targetUrl.searchParams.set('value', challenge.id.endsWith('.btn-idb-eval') ? persistentCode : persistentToken)
        if (challenge.id.startsWith('iast.atomic.iast-iast-client-json-parsing.btn-parse')) targetUrl.searchParams.set('value', jsonParsePayload)
        if (challenge.id === blobWorkerCaseId) targetUrl.searchParams.set('value', blobWorkerCode)
        if (frameNavigationCases.has(challenge.id)) targetUrl.searchParams.set('destination', new URL('./?fixture=selected-frame', targetUrl).href)
        if (locationNavigationCases.has(challenge.id)) targetUrl.searchParams.set('destination', locationSelectedRoute)
        if (challenge.id === windowOpenCaseId) targetUrl.searchParams.set('destination', locationSelectedRoute)
        if (challenge.id === javascriptHrefCaseId) targetUrl.searchParams.set('value', javascriptHrefCode)
        if (formJavascriptCases.has(challenge.id)) targetUrl.searchParams.set('value', formJavascriptCode)
        if (wildcardMessageCases.has(challenge.id) || outboundChannelCases.has(challenge.id)) targetUrl.searchParams.set('secret', syntheticMessageSecret)
        if (challenge.id === serviceWorkerCaseId) targetUrl.searchParams.set('script', './case-sw.js')
        if (challenge.id === 'iast.atomic.iast-iast-dom-url-navigation.btn-attr-href') {
          targetUrl.searchParams.set('q', 'test')
          targetUrl.searchParams.set('selected', 'query')
        }
        const response = await page.goto(targetUrl.href, { waitUntil: 'domcontentloaded' })
        assert.equal(response.status(), 200, identity)
        assert.equal(await page.locator('[data-variant="' + variant + '"]').count(), 1, identity)
        const input = await page.locator('#case-input').inputValue()
        if (domXssCases.has(challenge.id)) assert.equal(input, domXssPayload, identity + ': query source was not read')
        if (storageTokenCases.has(challenge.id)) assert.equal(input, 'ptk_demo_session_token_from_query', identity + ': token query field was not read')
        if (debugLogCases.has(challenge.id)) assert.equal(input, 'ptk_demo_session_token_from_query', identity + ': secret query field was not read')
        if (policyCases.has(challenge.id)) assert.equal(input, policyCases.get(challenge.id), identity + ': policy query field was not read')
        if (challenge.id === xpathCaseId) assert.equal(input, xpathExpression, identity + ': XPath query field was not read')
        if (challenge.id === clobberCaseId) assert.equal(input, clobberDestination, identity + ': destination query field was not read')
        const before = page.url()
        const requestsBeforeAction = requests.length
        const responseFormPayload = responseFormCases.has(challenge.id)
          ? page.waitForResponse(response => new URL(response.url()).pathname === new URL('./payload.json', page.url()).pathname)
          : null
        const submittedFormRequest = formSubmitCases.has(challenge.id)
          ? page.waitForRequest(request => new URL(request.url()).searchParams.has('fixture') && request.method() === 'POST')
          : null
        const frameNavigationRequest = frameNavigationCases.has(challenge.id)
          ? page.waitForRequest(request => ['selected-frame', 'safe-frame'].includes(new URL(request.url()).searchParams.get('fixture')))
          : null
        const safeFormJavascriptRequest = formJavascriptCases.has(challenge.id) && variant === 'fixed'
          ? page.waitForRequest(request => new URL(request.url()).searchParams.get('fixture') === 'safe' && request.method() === 'POST')
          : null
        await page.locator('#run-case').click({ noWaitAfter: true })
        await page.waitForFunction(previous => {
          return ['complete', 'boundary', 'unsupported', 'permission-required'].includes(document.querySelector('#evidence')?.dataset.state) || location.href !== previous
        }, before, { timeout: 15000 })
        if (routeControlledCases.has(challenge.id) || locationNavigationCases.has(challenge.id)) await page.locator('#evidence[data-state="complete"]').waitFor({ timeout: 15000 })
        const state = await page.locator('#evidence').getAttribute('data-state')
        const message = await page.locator('#evidence').textContent()
        if (state === 'unsupported') {
          if (!challenge.id.includes('sethtmlunsafe') && !challenge.id.includes('client-sql-injection')) assert.equal(variant, 'review', identity)
          assert.ok(unsupported.has(challenge.id), identity + ': unreviewed unsupported API')
          assert.ok(message.includes(unsupported.get(challenge.id)), identity + ': explicit API requirement missing')
          const capabilityMissing = await page.evaluate(name => name === 'CRMF' ? typeof crypto.generateCRMFRequest !== 'function' : name === 'execScript' ? typeof window.execScript !== 'function' : name === 'Element.setHTMLUnsafe' ? typeof Element.prototype.setHTMLUnsafe !== 'function' : name === 'ShadowRoot.setHTMLUnsafe' ? typeof ShadowRoot.prototype.setHTMLUnsafe !== 'function' : typeof openDatabase !== 'function', unsupported.get(challenge.id))
          assert.equal(capabilityMissing, true, identity + ': supported operation must not be skipped')
        } else if (state === 'permission-required') {
          assert.equal(variant, 'review', identity)
          assert.equal(challenge.operationKind, 'clipboard-write', identity)
          assert.match(message, /Clipboard permission/, identity)
        } else {
          assert.equal(state, 'complete', identity + ': unexpected failure: ' + message)
          if (variant === 'review' && executionKinds.has(challenge.operationKind) && challenge.id !== serviceWorkerCaseId) {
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
          if (policyCases.has(challenge.id) && !challenge.id.endsWith('.btn-dompurify')) {
            if (challenge.id.endsWith('.btn-create-html')) {
              if (variant === 'review') {
                await page.waitForFunction(() => document.querySelector('#output')?.dataset.ptkExecuted === 'true')
                assert.equal(await page.locator('#output [data-ptk-evidence]').count(), 1, identity + ': selected HTML reached live DOM')
              } else {
                assert.equal(await page.locator('#output').textContent(), input, identity + ': selected HTML remained text')
                assert.equal(await page.locator('#output').getAttribute('data-ptk-executed'), null, identity)
              }
            } else if (challenge.id.endsWith('.btn-create-script')) {
              assert.equal(await page.locator('#output').getAttribute(variant === 'review' ? 'data-ptk-executed' : 'data-ptk-safe'), 'true', identity + ': policy result code executed')
              if (variant === 'fixed') assert.equal(await page.locator('#output').textContent(), input, identity + ': selected code remained text')
            } else {
              assert.equal(await page.locator('#output').getAttribute(variant === 'review' ? 'data-ptk-executed' : 'data-ptk-safe'), 'true', identity + ': policy result URL executed')
              assert.match(await page.locator('head script[src]').last().getAttribute('src'), variant === 'review' ? /case-script\.js$/ : /fixed-script\.js$/, identity + ': selected versus constant script URL')
              if (variant === 'fixed') assert.equal(await page.locator('#output').textContent(), input, identity + ': selected script URL remained text')
            }
          }
          if (challenge.id === 'iast.atomic.iast-iast-trusted-types-and-sanitizer-misuse.btn-create-script-url') {
            const scriptUrl = 'data:text/javascript,' + encodeURIComponent("document.querySelector('#output').dataset.ptkDataExecuted='true'")
            const scriptCase = new URL(route, baseUrl + '/')
            scriptCase.searchParams.set('value', scriptUrl)
            await page.goto(scriptCase.href, { waitUntil: 'domcontentloaded' })
            await page.locator('#run-case').click()
            await page.locator('#evidence[data-state="complete"]').waitFor()
            const scriptSrc = await page.locator('head script[src]').last().getAttribute('src')
            assert.equal(scriptSrc, variant === 'review' ? scriptUrl : './fixed-script.js', identity + ': data script URL versus constant script URL')
            if (variant === 'review') await page.waitForFunction(() => document.querySelector('#output')?.dataset.ptkDataExecuted === 'true', null, { timeout: 2500 })
            else assert.equal(await page.locator('#output').getAttribute('data-ptk-data-executed'), null, identity + ': safe policy did not execute selected data script')
            rows.push({ id: challenge.id + '.data-variant', engine, variant, state: 'complete', message: 'Exact script.src data URL execution boundary verified' })
          }
          if (challenge.id === xpathCaseId) {
            assert.equal(await page.locator('#ptk-fixture-private-note').getAttribute('hidden'), '', identity + ': synthetic note must remain hidden')
            assert.equal(await page.locator('#output').textContent(), variant === 'review' ? 'PTK synthetic private note' : xpathExpression, identity + ': query selector must only select the note in review')
          }
          if (challenge.id === clobberCaseId) {
            const observed = await page.evaluate(() => ({
              named: window.ptkConfiguredDestination?.id || null,
              link: document.querySelector('#case-link')?.getAttribute('href'),
              visible: document.querySelector('#output a')?.textContent
            }))
            assert.equal(observed.named, variant === 'review' ? 'ptkConfiguredDestination' : null, identity + ': named property resolution')
            assert.equal(observed.link, variant === 'review' ? clobberDestination : '#output', identity + ': subsequent link destination')
            if (variant === 'fixed') assert.equal(observed.visible, input, identity + ': query destination remained literal text')
          }
          if (inboundCases.has(challenge.id)) {
            if (challenge.id.endsWith('.btn-broadcast-innerhtml')) {
              if (variant === 'review') {
                await page.waitForFunction(() => document.querySelector('#output')?.dataset.ptkExecuted === 'true')
                assert.equal(await page.locator('#output [data-ptk-evidence]').count(), 1, identity + ': inbound markup entered HTML sink')
              } else {
                assert.equal(await page.locator('#output [data-ptk-control]').count(), 1, identity + ': same HTML sink received constant markup')
                assert.ok((await page.locator('#output').textContent()).includes(input), identity + ': received message remained text')
                assert.equal(await page.locator('#output').getAttribute('data-ptk-executed'), null, identity)
              }
            } else if (challenge.id.endsWith('.btn-broadcast-window')) {
              await page.waitForFunction(variant => document.querySelector('#output')?.dataset[variant === 'review' ? 'ptkExecuted' : 'ptkSafe'] === 'true', variant)
              if (variant === 'fixed') {
                assert.equal(await page.locator('#output').textContent(), input, identity + ': inbound Blob HTML remained text')
                assert.equal(await page.locator('#output').getAttribute('data-ptk-executed'), null, identity)
              }
            } else if (challenge.id.endsWith('.btn-port-eval')) {
              assert.equal(await page.locator('#output').getAttribute(variant === 'review' ? 'data-ptk-executed' : 'data-ptk-safe'), 'true', identity + ': exact eval side executed')
              if (variant === 'fixed') {
                assert.equal(await page.locator('#output').textContent(), input, identity + ': received code remained text')
                assert.equal(await page.locator('#output').getAttribute('data-ptk-executed'), null, identity)
              }
            } else if (challenge.id.endsWith('.btn-port-formaction')) {
              const formAction = await page.locator('#case-submit').evaluate(button => button.formAction)
              assert.equal(formAction, variant === 'review' ? input : new URL('./', page.url()).href, identity + ': inbound button form target')
              if (variant === 'fixed') assert.equal(await page.locator('#output').textContent(), input, identity + ': inbound URL remained text')
            } else {
              const action = await page.locator('#case-form').getAttribute('action')
              assert.equal(action, variant === 'review' ? input : new URL('./', page.url()).href, identity + ': worker-backed form target')
              if (variant === 'fixed') assert.equal(await page.locator('#output').textContent(), input, identity + ': received URL remained text')
            }
          }
          if (storageRequestCases.has(challenge.id)) {
            const observed = await page.evaluate(() => ({ stored: localStorage.getItem('ptkAtomicSessionForRequest'), output: document.querySelector('#output')?.textContent }))
            assert.equal(observed.stored, input, identity + ': localStorage value must persist')
            assert.equal(observed.output, input, identity + ': storage read must remain visible')
            const actionRequests = requests.slice(requestsBeforeAction).filter(request => new URL(request.url).pathname === new URL(route, baseUrl).pathname)
            assert.equal(actionRequests.length, 1, identity + ': exact request from the action')
            const request = new URL(actionRequests[0].url)
            assert.equal(actionRequests[0].method, 'GET', identity + ': request method')
            assert.equal(request.searchParams.get('session'), variant === 'review' ? input : null, identity + ': selected storage token in URL')
            assert.equal(request.searchParams.get('fixture'), variant === 'fixed' ? 'ready' : null, identity + ': constant repaired URL')
          }
          if (responseFormCases.has(challenge.id)) {
            const field = challenge.id.endsWith('-js') ? 'formJavascriptAction' : 'formAction'
            const payloadResponse = await responseFormPayload
            assert.equal(payloadResponse.status(), 200, identity + ': response payload')
            const payload = await payloadResponse.json()
            const target = challenge.id.includes('.btn-formaction') ? '#case-submit' : '#case-form'
            const attribute = challenge.id.includes('.btn-formaction') ? 'formaction' : 'action'
            const selected = await page.locator(target).getAttribute(attribute)
            assert.equal(selected, variant === 'review' ? payload[field] : new URL('./', page.url()).href, identity + ': response field versus constant target')
            if (variant === 'fixed') assert.equal(await page.locator('#output').textContent(), payload[field], identity + ': response field remained text')
          }
          if (routeControlledCases.has(challenge.id)) {
            assert.equal(new URL(page.url()).hash, variant === 'review' ? `#selected=${selectedRoute}` : '#safe-route', identity + ': exact route transition')
            assert.equal(await page.locator('#output').textContent(), selectedRoute, identity + ': hash-route source read')
          }
          if (formHijackCases.has(challenge.id)) {
            const target = challenge.id.endsWith('.btn-formaction') ? '#case-submit' : '#case-form'
            const attribute = challenge.id.endsWith('.btn-formaction') ? 'formaction' : 'action'
            assert.equal(await page.locator(target).getAttribute(attribute), variant === 'review' ? formHijackDestination : new URL('./', page.url()).href, identity + ': query-selected versus constant form target')
            assert.equal(await page.locator('#output').textContent(), formHijackDestination, identity + ': source read remains visible')
            assert.equal(requests.slice(requestsBeforeAction).filter(request => new URL(request.url).origin !== baseUrl).length, 0, identity + ': form target was assigned without submitting externally')
          }
          if (formSubmitCases.has(challenge.id)) {
            const submitted = await submittedFormRequest.catch(error => { throw new Error(`${error.message}; observed requests: ${JSON.stringify(requests.slice(requestsBeforeAction))}`) })
            const url = new URL(submitted.url())
            assert.equal(url.origin, baseUrl, identity + ': local form submission target')
            assert.equal(url.searchParams.get('fixture'), variant === 'review' ? 'selected-target' : 'safe', identity + ': query-selected versus constant submitted target')
            assert.equal(submitted.postData(), 'ptk=form-evidence', identity + ': actual form data was submitted')
            assert.equal(await page.locator('#output').textContent(), targetUrl.searchParams.get('destination'), identity + ': selected query field was read')
          }
          if (challenge.id === clipboardCaseId) {
            assert.equal(await page.evaluate(() => navigator.clipboard.readText()), variant === 'review' ? clipboardSecret : 'fixture-ready', identity + ': actual clipboard contents')
            assert.equal(await page.locator('#output').textContent(), clipboardSecret, identity + ': query value remained visible')
          }
          if (fileReaderCases.has(challenge.id)) {
            if (variant === 'review') {
              await page.waitForFunction(() => document.querySelector('#output')?.dataset.ptkExecuted === 'true')
              assert.equal(await page.locator('#output img[data-ptk-evidence="file-reader"]').count(), 1, identity + ': decoded file content reached HTML interpretation')
            } else {
              assert.equal(await page.locator('#output').textContent(), fileReaderMarkup, identity + ': decoded file content stayed literal')
              assert.equal(await page.locator('#output').getAttribute('data-ptk-executed'), null, identity + ': no handler execution')
            }
          }
          if (persistentCases.has(challenge.id)) {
            const selected = challenge.id.endsWith('.btn-idb-eval') ? persistentCode : persistentToken
            if (challenge.id.includes('.btn-cache-')) {
              const stored = await page.evaluate(async () => { const cache = await caches.open('ptk-atomic-persistent'); const response = await cache.match('./atomic-value'); return response?.text() })
              if (challenge.id.endsWith('.btn-cache-put')) {
                assert.equal(stored, variant === 'review' ? selected : 'fixture-ready', identity + ': actual Cache Storage value')
                assert.equal(await page.locator('#output').textContent(), selected, identity + ': selected query field')
              } else {
                assert.equal(stored, new URL('./?session=' + encodeURIComponent(selected), page.url()).href, identity + ': cached selected URL')
                assert.equal(await page.locator('#output').textContent(), stored, identity + ': cached URL read')
                const actualRequests = requests.slice(requestsBeforeAction).filter(request => { const url = new URL(request.url); return url.searchParams.has('session') || url.searchParams.has('fixture') })
                assert.equal(actualRequests.length, 1, identity + ': exactly one fetch from the action')
                const url = new URL(actualRequests[0].url)
                assert.equal(url.searchParams.get('session'), variant === 'review' ? selected : null, identity + ': selected token in request URL')
                assert.equal(url.searchParams.get('fixture'), variant === 'fixed' ? 'safe' : null, identity + ': constant safe URL')
              }
            } else {
              const stored = await page.evaluate(async () => { const database = await new Promise((resolve, reject) => { const request = indexedDB.open('ptk-atomic-persistent', 1); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error) }); try { return await new Promise((resolve, reject) => { const request = database.transaction('values').objectStore('values').get('session'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error) }) } finally { database.close() } })
              assert.equal(stored, variant === 'fixed' && challenge.id.endsWith('.btn-idb-put') ? 'fixture-ready' : selected, identity + ': actual IndexedDB value')
              assert.equal(await page.locator('#output').textContent(), selected, identity + ': selected query field')
              if (challenge.id.endsWith('.btn-idb-eval')) assert.equal(await page.locator('#output').getAttribute(variant === 'review' ? 'data-ptk-executed' : 'data-ptk-safe'), 'true', identity + ': stored code versus constant code')
            }
          }
          if (challenge.id === 'iast.atomic.iast-iast-indexeddb-cache-storage.btn-cache-fetch') {
            const xhrCase = new URL(route, baseUrl + '/')
            xhrCase.searchParams.set('transport', 'xhr')
            xhrCase.searchParams.set('value', persistentToken)
            await page.goto(xhrCase.href, { waitUntil: 'domcontentloaded' })
            const xhrRequest = page.waitForRequest(request => request.resourceType() === 'xhr' && ['session', 'fixture'].some(key => new URL(request.url()).searchParams.has(key)))
            await page.locator('#run-case').click()
            await page.locator('#evidence[data-state="complete"]').waitFor()
            const observed = new URL((await xhrRequest).url())
            assert.equal(observed.searchParams.get('session'), variant === 'review' ? persistentToken : null, identity + ': cached URL shaped exact XHR target')
            assert.equal(observed.searchParams.get('fixture'), variant === 'fixed' ? 'safe' : null, identity + ': repaired XHR used constant target')
            rows.push({ id: challenge.id + '.xhr-variant', engine, variant, state: 'complete', message: 'Exact Cache Storage read and XHR URL verified' })
          }
          if (challenge.id === jsonParseCaseId) {
            assert.equal(input, jsonParsePayload, identity + ': exact query-selected JSON')
            assert.equal(await page.locator('#output').textContent(), 'PTK runtime evidence', identity + ': parsed name')
            assert.equal(await page.locator('#output').getAttribute('data-ptk-executed'), variant === 'review' ? 'true' : null, identity + ': unsafe merge versus allowed field copy')
            assert.equal(await page.evaluate(() => Object.prototype.ptkMarker), undefined, identity + ': global prototype remains untouched')
          }
          if (variant === 'review' && challenge.id.endsWith('.btn-rtc')) {
            assert.equal(await page.locator('#output').textContent(), input, identity + ': real peer message must arrive')
            assert.match(message, /received through loopback RTCDataChannel/, identity)
          }
          if (challenge.operationKind === 'storage-execution') {
            if (variant === 'fixed') await page.waitForFunction(() => document.querySelector('#output')?.dataset.ptkSafe === 'true', null, { timeout: 1000 })
            const observed = await page.evaluate(() => ({ stored: localStorage.getItem('ptkAtomicExecution'), output: document.querySelector('#output').textContent, safe: document.querySelector('#output').dataset.ptkSafe }))
            assert.equal(observed.stored, input, identity + ': storage source must be written and read')
            if (variant === 'review') assert.equal(observed.output, 'PTK runtime evidence', identity + ': stored code must execute')
            else {
              assert.equal(observed.output, input, identity + ': stored code must remain data')
              assert.equal(observed.safe, 'true', identity + ': constant code must reach the same execution sink')
            }
          }
          if (storageTokenCases.has(challenge.id)) {
            const storage = storageTokenCases.get(challenge.id)
            const observed = await page.evaluate(kind => ({
              token: kind === 'localStorage' ? localStorage.getItem('ptkAtomicDemoSession') : kind === 'sessionStorage' ? sessionStorage.getItem('ptkAtomicDemoSession') : (document.cookie.match(/(?:^|; )ptkAtomicDemoSession=([^;]*)/) || [])[1] || null,
              publicData: kind === 'localStorage' ? localStorage.getItem('ptkAtomicPublicNotice') : kind === 'sessionStorage' ? sessionStorage.getItem('ptkAtomicPublicNotice') : (document.cookie.match(/(?:^|; )ptkAtomicPublicNotice=([^;]*)/) || [])[1] || null
            }), storage)
            assert.equal(await page.locator('#output').textContent(), input, identity + ': selected token remains visible as text')
            assert.equal(observed.token, variant === 'review' ? input : null, identity + ': synthetic session token persistence')
            assert.equal(observed.publicData, variant === 'fixed' ? 'fixture-ready' : null, identity + ': constant write at same storage boundary')
          }
          if (debugLogCases.has(challenge.id)) {
            const matchingMethod = consoleMessages.filter(message => message.type === debugLogCases.get(challenge.id))
            assert.equal(matchingMethod.length, 1, identity + ': exact console method was not called once')
            assert.equal(matchingMethod[0].text, variant === 'review' ? input : 'fixture-ready', identity + ': console argument did not match the selected source/control')
            assert.equal(await page.locator('#output').textContent(), input, identity + ': selected token remains literal text')
          }
          if (challenge.operationKind === 'javascript-execution' || challenge.operationKind === 'string-timer') {
            if (variant === 'review') await page.waitForFunction(() => document.querySelector('#output')?.textContent === 'PTK runtime evidence')
            else {
              await page.waitForFunction(() => document.querySelector('#output')?.dataset.ptkSafe === 'true')
              assert.equal(await page.locator('#output').textContent(), input, identity + ': input must remain literal')
            }
          }
          if (challenge.id.endsWith('.btn-sethtmlunsafe')) {
            assert.equal(await page.locator('#output [data-ptk-evidence]').count(), variant === 'review' ? 1 : 0, identity)
            assert.equal(await page.locator('#output [data-ptk-control]').count(), variant === 'fixed' ? 1 : 0, identity)
            if (variant === 'review') await page.waitForFunction(() => document.querySelector('#output')?.dataset.ptkExecuted === 'true')
            else assert.equal(await page.locator('#output').getAttribute('data-ptk-executed'), null, identity)
          }
          if (challenge.id.endsWith('.btn-shadow-sethtmlunsafe')) {
            const shadow = await page.evaluate(() => ({ review: !!document.querySelector('#output').shadowRoot?.querySelector('[data-ptk-evidence]'), fixed: !!document.querySelector('#output').shadowRoot?.querySelector('[data-ptk-control]') }))
            assert.equal(shadow.review, variant === 'review', identity)
            assert.equal(shadow.fixed, variant === 'fixed', identity)
            if (variant === 'review') await page.waitForFunction(() => document.querySelector('#output')?.dataset.ptkExecuted === 'true')
            else assert.equal(await page.locator('#output').getAttribute('data-ptk-executed'), null, identity)
          }
          if (challenge.id.startsWith('iast.atomic.iast-iast-dom-parser-xss.') && (challenge.id.endsWith('.btn-domparser') || challenge.id.endsWith('.btn-range'))) {
            if (variant === 'review') {
              await page.waitForFunction(() => document.querySelector('#output')?.dataset.ptkExecuted === 'true')
              assert.equal(await page.locator('#output [data-ptk-evidence]').count(), 1, identity)
            } else {
              assert.equal(await page.locator('#output [data-ptk-control]').count(), 1, identity)
              assert.equal(await page.locator('#output').getAttribute('data-ptk-executed'), null, identity)
              assert.ok((await page.locator('#output').textContent()).includes(input), identity + ': input must remain literal')
            }
          }
          if (domXssCases.has(challenge.id)) {
            if (variant === 'review') {
              await page.waitForFunction(() => document.querySelector('#output')?.dataset.ptkExecuted === 'true')
            } else {
              assert.equal(await page.locator('#output').getAttribute('data-ptk-executed'), null, identity)
              assert.ok((await page.locator('#output').textContent()).includes(input), identity + ': input must remain literal')
              if (challenge.id.endsWith('.inlineevent')) assert.equal(await page.locator('#output').getAttribute('data-ptk-safe'), 'true', identity)
              else if (challenge.id.endsWith('.documentwrite')) assert.equal(await page.locator('#preview').evaluate(frame => frame.contentDocument?.querySelector('[data-ptk-control]')?.textContent), 'Known safe markup', identity)
              else assert.equal(await page.locator('#output [data-ptk-control], #output[data-ptk-control]').count(), 1, identity)
            }
          }
          if (secondaryDomXssCases.has(challenge.id)) {
            assert.equal(await page.evaluate(() => localStorage.getItem('ptkAtomicSecondaryHtml')), input, identity + ': storage source was not written and read')
            if (variant === 'review') {
              await page.waitForFunction(() => document.querySelector('#output')?.dataset.ptkExecuted === 'true')
            } else {
              assert.equal(await page.locator('#output').getAttribute('data-ptk-executed'), null, identity)
              assert.ok((await page.locator('#output').textContent()).includes(input), identity + ': stored value must remain literal')
              if (challenge.id.endsWith('.btn-inline')) assert.equal(await page.locator('#output').getAttribute('data-ptk-safe'), 'true', identity)
              else if (challenge.id.endsWith('.btn-write') || challenge.id.endsWith('.btn-srcdoc')) {
                await page.waitForFunction(() => !!document.querySelector('#preview')?.contentDocument?.querySelector('[data-ptk-control]'))
                assert.equal(await page.locator('#preview').evaluate(frame => frame.contentDocument?.querySelector('[data-ptk-control]')?.textContent), 'Known safe markup', identity)
              }
              else assert.equal(await page.locator('#output [data-ptk-control], #output[data-ptk-control]').count(), 1, identity)
            }
          }
          if (responseDomCases.has(challenge.id)) {
            const field = challenge.id.endsWith('.btn-adjacent') || challenge.id.endsWith('.btn-mutation') || challenge.id.endsWith('.btn-fragment') ? 'htmlFragment' : 'html'
            const payload = await page.evaluate(async () => (await fetch('./payload.json').then(response => response.json())))
            if (variant === 'review') {
              await page.waitForFunction(() => document.querySelector('#output')?.dataset.ptkExecuted === 'true')
              assert.equal(await page.locator('#output').getAttribute('data-ptk-executed'), 'true', identity)
            } else {
              assert.equal(await page.locator('#output').getAttribute('data-ptk-executed'), null, identity)
              assert.ok((await page.locator('#output').textContent()).includes(payload[field]), identity + ': response field remained literal text')
              const constant = challenge.id.endsWith('.btn-write')
                ? await page.locator('#preview').evaluate(frame => frame.contentDocument?.querySelector('[data-ptk-control]')?.textContent)
                : await page.locator('#output [data-ptk-control], #output[data-ptk-control]').first().textContent()
              assert.equal(constant, 'Known safe markup', identity + ': same sink received constant markup')
            }
          }
          if (blobObjectUrlCases.has(challenge.id)) {
            if (challenge.id.endsWith('.btn-iframe-url')) {
              assert.match(await page.locator('#preview').getAttribute('src'), /^blob:/, identity + ': iframe used an object URL')
              if (variant === 'review') {
                await page.waitForFunction(() => document.querySelector('#output')?.dataset.ptkExecuted === 'true')
              } else {
                await page.waitForFunction(() => !!document.querySelector('#preview')?.contentDocument?.querySelector('[data-ptk-control]'))
                assert.equal(await page.locator('#output').textContent(), input, identity + ': input remained literal text')
                assert.equal(await page.locator('#output').getAttribute('data-ptk-executed'), null, identity)
              }
            } else if (challenge.id.endsWith('.btn-script-url')) {
              assert.match(await page.locator('script[src^="blob:"]').last().getAttribute('src'), /^blob:/, identity + ': script used an object URL')
              if (variant === 'review') await page.waitForFunction(() => document.querySelector('#output')?.dataset.ptkExecuted === 'true')
              else {
                await page.waitForFunction(() => document.querySelector('#output')?.dataset.ptkSafe === 'true')
                assert.equal(await page.locator('#output').textContent(), input, identity + ': input remained literal text')
                assert.equal(await page.locator('#output').getAttribute('data-ptk-executed'), null, identity)
              }
            } else if (challenge.id.endsWith('.btn-window-url')) {
              if (variant === 'review') await page.waitForFunction(() => document.querySelector('#output')?.dataset.ptkExecuted === 'true')
              else {
                await page.waitForFunction(() => document.querySelector('#output')?.dataset.ptkSafe === 'true')
                assert.equal(await page.locator('#output').textContent(), input, identity + ': input remained literal text')
                assert.equal(await page.locator('#output').getAttribute('data-ptk-executed'), null, identity)
              }
            } else if (variant === 'review') {
              assert.equal(await page.locator('#output').textContent(), 'PTK runtime evidence', identity + ': input code executed in Worker')
            } else {
              assert.equal(await page.locator('#output').textContent(), input, identity + ': input remained literal text')
              assert.equal(await page.locator('#output').getAttribute('data-ptk-safe'), 'true', identity + ': constant Worker code ran')
            }
          }
          if (challenge.id === 'iast.atomic.iast-iast-dom-url-navigation.btn-attr-href') {
            assert.equal(await page.locator('#case-link').getAttribute('href'), 'test', identity + ': equal-value initial write')
            assert.equal(await page.locator('#output').textContent(), 'test', identity)
            for (const [selected, q, expected] of [
              ['query', 'https://example.invalid/destination', variant === 'review' ? 'https://example.invalid/destination' : 'test'],
              ['storage', 'https://example.invalid/destination', 'test']
            ]) {
              const switched = new URL(route, baseUrl + '/')
              switched.searchParams.set('q', q)
              switched.searchParams.set('selected', selected)
              await page.goto(switched.href, { waitUntil: 'domcontentloaded' })
              await page.locator('#run-case').click()
              await page.waitForFunction(() => document.querySelector('#evidence')?.dataset.state === 'complete')
              assert.equal(await page.locator('#case-link').getAttribute('href'), expected, identity + ': selected operand ' + selected)
            }
          }
        }
        if (challenge.id === blobWorkerCaseId) assert.equal(input, blobWorkerCode, identity + ': query-selected Worker script body')
          if (frameNavigationCases.has(challenge.id)) {
            const request = await frameNavigationRequest
            const expected = variant === 'review' ? targetUrl.searchParams.get('destination') : new URL('./?fixture=safe-frame', targetUrl).href
            assert.equal(request.url(), expected, identity + ': actual frame navigation request')
            assert.equal(await page.locator('#preview').getAttribute('src'), expected, identity + ': exact frame setter target')
            assert.equal(await page.locator('#output').textContent(), targetUrl.searchParams.get('destination'), identity + ': query field read')
            const schemeCode = "void(parent.document.querySelector('#output').dataset.ptkExecuted='true')"
            const schemeUrl = 'javascript:' + schemeCode
            const schemeCase = new URL(route, baseUrl + '/')
            schemeCase.searchParams.set('destination', schemeUrl)
            await page.goto(schemeCase.href, { waitUntil: 'domcontentloaded' })
            await page.locator('#run-case').click()
            await page.locator('#evidence[data-state="complete"]').waitFor()
            assert.equal(await page.locator('#preview').getAttribute('src'), variant === 'review' ? schemeUrl : new URL('./?fixture=safe-frame', schemeCase).href, identity + ': javascript scheme variant used the same frame setter')
            if (variant === 'review') await page.waitForFunction(() => document.querySelector('#output')?.dataset.ptkExecuted === 'true', null, { timeout: 2500 })
            else assert.equal(await page.locator('#output').getAttribute('data-ptk-executed'), null, identity + ': safe frame setter did not execute selected code')
            rows.push({ id: challenge.id + '.javascript-variant', engine, variant, state: 'complete', message: 'Exact frame setter and script execution boundary verified' })
            const dataHtml = '<script>document.documentElement.dataset.ptkExecuted="true"</script><p>PTK data URL marker</p>'
            const dataUrl = 'data:text/html,' + encodeURIComponent(dataHtml)
            const dataCase = new URL(route, baseUrl + '/')
            dataCase.searchParams.set('destination', dataUrl)
            await page.goto(dataCase.href, { waitUntil: 'domcontentloaded' })
            await page.locator('#run-case').click()
            await page.locator('#evidence[data-state="complete"]').waitFor()
            assert.equal(await page.locator('#preview').getAttribute('src'), variant === 'review' ? dataUrl : new URL('./?fixture=safe-frame', dataCase).href, identity + ': data scheme variant used the same frame setter')
            if (variant === 'review') {
              await page.frameLocator('#preview').locator('html[data-ptk-executed="true"]').waitFor({ state: 'attached', timeout: 2500 })
              assert.equal(await page.frameLocator('#preview').locator('p').textContent(), 'PTK data URL marker', identity + ': data URL document rendered')
            } else assert.equal(await page.frameLocator('#preview').locator('html').getAttribute('data-ptk-executed'), null, identity + ': safe frame did not execute data URL script')
            rows.push({ id: challenge.id + '.data-variant', engine, variant, state: 'complete', message: 'Exact frame setter and data URL execution boundary verified' })
          }
          if (locationNavigationCases.has(challenge.id)) {
            assert.equal(new URL(page.url()).hash, variant === 'review' ? `#selected=${locationSelectedRoute}` : '#safe-route', identity + ': exact Location client route')
            assert.equal(await page.locator('#output').textContent(), locationSelectedRoute, identity + ': selected query field was read')
            const schemeUrl = "javascript:void(document.querySelector('#output').dataset.ptkExecuted='true')"
            const schemeCase = new URL(route, baseUrl + '/')
            schemeCase.searchParams.set('destination', schemeUrl)
            await page.goto(schemeCase.href, { waitUntil: 'domcontentloaded' })
            await page.locator('#run-case').click()
            await page.locator('#evidence[data-state="complete"]').waitFor()
            if (variant === 'review') await page.waitForFunction(() => document.querySelector('#output')?.dataset.ptkExecuted === 'true', null, { timeout: 2500 })
            else assert.equal(await page.locator('#output').getAttribute('data-ptk-executed'), null, identity + ': constant Location target did not execute selected code')
            rows.push({ id: challenge.id + '.javascript-variant', engine, variant, state: 'complete', message: 'Exact Location setter and javascript URL execution boundary verified' })
            const dataHtml = '<script>document.documentElement.dataset.ptkExecuted="true"</script><p>PTK data location marker</p>'
            const dataUrl = 'data:text/html,' + encodeURIComponent(dataHtml)
            const dataCase = new URL(route, baseUrl + '/')
            dataCase.searchParams.set('destination', dataUrl)
            await page.goto(dataCase.href, { waitUntil: 'domcontentloaded' })
            await page.locator('#run-case').click()
            await page.locator('#evidence[data-state="complete"]').waitFor()
            if (variant === 'review') {
              await page.frameLocator('#preview').locator('html[data-ptk-executed="true"]').waitFor({ state: 'attached', timeout: 2500 })
              assert.equal(await page.frameLocator('#preview').locator('p').textContent(), 'PTK data location marker', identity + ': child Location data document rendered')
            } else assert.equal(await page.frameLocator('#preview').locator('html').getAttribute('data-ptk-executed'), null, identity + ': constant child Location target did not execute data script')
            rows.push({ id: challenge.id + '.data-variant', engine, variant, state: 'complete', message: 'Exact child Location setter and data URL execution boundary verified' })
          }
          if (challenge.id === windowOpenCaseId) {
            for (let i = 0; openedPages.length === 0 && i < 100; i++) await pause(50)
            assert.equal(openedPages.length, 1, identity + ': one popup was opened')
            await openedPages[0].waitForURL(url => Boolean(url.hash), { timeout: 6000 })
            assert.equal(new URL(openedPages[0].url()).hash, variant === 'review' ? `#selected=${locationSelectedRoute}` : '#safe-route', identity + ': exact popup client route')
            assert.equal(await page.locator('#output').textContent(), locationSelectedRoute, identity + ': selected query field was read')
            const schemeUrl = "javascript:void(opener.document.querySelector('#output').dataset.ptkExecuted='true')"
            const schemeCase = new URL(route, baseUrl + '/')
            schemeCase.searchParams.set('destination', schemeUrl)
            await page.goto(schemeCase.href, { waitUntil: 'domcontentloaded' })
            await page.locator('#run-case').click()
            await page.locator('#evidence[data-state="complete"]').waitFor()
            if (variant === 'review') {
              await page.waitForFunction(() => document.querySelector('#output')?.dataset.ptkExecuted === 'true', null, { timeout: 2500 })
              assert.equal(openedPages.length, 1, identity + ': javascript URL executed without a second popup page')
            } else {
              for (let i = 0; openedPages.length < 2 && i < 100; i++) await pause(50)
              assert.equal(openedPages.length, 2, identity + ': constant safe target opened a second popup')
              assert.equal(await page.locator('#output').getAttribute('data-ptk-executed'), null, identity + ': constant popup target did not execute selected code')
            }
            rows.push({ id: challenge.id + '.javascript-variant', engine, variant, state: 'complete', message: 'Exact window.open javascript URL execution boundary verified' })
            const dataHtml = '<script>document.documentElement.dataset.ptkExecuted="true"</script><p>PTK data window marker</p>'
            const dataUrl = 'data:text/html,' + encodeURIComponent(dataHtml)
            const dataCase = new URL(route, baseUrl + '/')
            dataCase.searchParams.set('destination', dataUrl)
            await page.goto(dataCase.href, { waitUntil: 'domcontentloaded' })
            await page.locator('#run-case').click()
            await page.locator('#evidence[data-state="complete"]').waitFor()
            if (variant === 'review') {
              await page.frameLocator('#preview').locator('html[data-ptk-executed="true"]').waitFor({ state: 'attached', timeout: 2500 })
              assert.equal(await page.frameLocator('#preview').locator('p').textContent(), 'PTK data window marker', identity + ': window.open data document rendered in named frame')
              assert.equal(await page.frameLocator('#preview').locator('html').evaluate(() => location.href), dataUrl, identity + ': exact data URL reached named frame')
            } else {
              assert.equal(await page.frameLocator('#preview').locator('html').getAttribute('data-ptk-executed'), null, identity + ': safe window.open target did not execute data document')
              assert.equal(new URL(await page.frameLocator('#preview').locator('html').evaluate(() => location.href)).hash, '#safe-route', identity + ': constant target reached named frame')
            }
            rows.push({ id: challenge.id + '.data-variant', engine, variant, state: 'complete', message: 'Exact window.open data URL execution boundary verified' })
          }
          if (challenge.id === javascriptHrefCaseId) {
            assert.equal(input, javascriptHrefCode, identity + ': query-selected code')
            assert.equal(await page.locator('#case-link').getAttribute('href'), variant === 'review' ? 'javascript:' + javascriptHrefCode : '#output', identity + ': exact href sink target')
            await page.locator('#case-link').click()
            if (variant === 'review') {
              await page.waitForFunction(() => document.querySelector('#output')?.dataset.ptkExecuted === 'true', null, { timeout: 2000 })
                .catch(error => { throw new Error(`${error.message}; console: ${JSON.stringify(consoleMessages)}`) })
              assert.equal(await page.locator('#output').getAttribute('data-ptk-executed'), 'true', identity + ': javascript URL executed')
            }
            else {
              assert.equal(await page.locator('#output').getAttribute('data-ptk-executed'), null, identity + ': safe link did not execute code')
              assert.equal(await page.locator('#output').textContent(), javascriptHrefCode, identity + ': selected code remained text')
            }
            const dataHtml = '<script>document.documentElement.dataset.ptkExecuted="true"</script><p>PTK data link marker</p>'
            const dataUrl = 'data:text/html,' + encodeURIComponent(dataHtml)
            const dataCase = new URL(route, baseUrl + '/')
            dataCase.searchParams.set('value', dataUrl)
            await page.goto(dataCase.href, { waitUntil: 'domcontentloaded' })
            await page.locator('#run-case').click()
            await page.locator('#evidence[data-state="complete"]').waitFor()
            assert.equal(await page.locator('#case-link').getAttribute('href'), variant === 'review' ? dataUrl : '#output', identity + ': data URL versus constant href')
            assert.equal(await page.locator('#case-link').getAttribute('target'), 'preview', identity + ': contained target frame')
            await page.locator('#case-link').click()
            if (variant === 'review') {
              await page.frameLocator('#preview').locator('html[data-ptk-executed="true"]').waitFor({ state: 'attached', timeout: 2500 })
              assert.equal(await page.frameLocator('#preview').locator('p').textContent(), 'PTK data link marker', identity + ': data link document rendered')
            } else assert.equal(await page.frameLocator('#preview').locator('html').getAttribute('data-ptk-executed'), null, identity + ': safe href did not execute selected data document')
            rows.push({ id: challenge.id + '.data-variant', engine, variant, state: 'complete', message: 'Exact href data URL execution boundary verified' })
          }
          if (formJavascriptCases.has(challenge.id)) {
            const target = challenge.id.endsWith('.btn-js-formaction') ? '#case-submit' : '#case-form'
            const attribute = challenge.id.endsWith('.btn-js-formaction') ? 'formaction' : 'action'
            assert.equal(input, formJavascriptCode, identity + ': query-selected form code')
            assert.equal(await page.locator(target).getAttribute(attribute), variant === 'review' ? 'javascript:' + formJavascriptCode : new URL('./?fixture=safe', page.url()).href, identity + ': exact form target setter')
            if (variant === 'review') await page.waitForFunction(() => document.querySelector('#output')?.dataset.ptkExecuted === 'true', null, { timeout: 2500 })
            else {
              const request = await safeFormJavascriptRequest
              assert.equal(new URL(request.url()).searchParams.get('fixture'), 'safe', identity + ': constant form submission')
              assert.equal(await page.locator('#output').getAttribute('data-ptk-executed'), null, identity + ': selected form code did not execute')
            }
            const dataHtml = '<script>document.documentElement.dataset.ptkExecuted="true"</script><p>PTK data form marker</p>'
            const dataUrl = 'data:text/html,' + encodeURIComponent(dataHtml)
            const dataCase = new URL(route, baseUrl + '/')
            dataCase.searchParams.set('value', dataUrl)
            await page.goto(dataCase.href, { waitUntil: 'domcontentloaded' })
            await page.locator('#run-case').click()
            await page.locator('#evidence[data-state="complete"]').waitFor()
            assert.equal(await page.locator(target).getAttribute(attribute), variant === 'review' ? dataUrl : new URL('./?fixture=safe', dataCase).href, identity + ': data form target versus constant target')
            if (variant === 'review') {
              await page.frameLocator('#preview').locator('html[data-ptk-executed="true"]').waitFor({ state: 'attached', timeout: 2500 })
              assert.equal(await page.frameLocator('#preview').locator('p').textContent(), 'PTK data form marker', identity + ': data form document rendered')
            } else assert.equal(await page.frameLocator('#preview').locator('html').getAttribute('data-ptk-executed'), null, identity + ': safe form target did not execute data document')
            rows.push({ id: challenge.id + '.data-variant', engine, variant, state: 'complete', message: 'Exact form target setter and data URL execution boundary verified' })
          }
          if (wildcardMessageCases.has(challenge.id)) {
            assert.equal(await page.locator('#output').textContent(), variant === 'review' ? syntheticMessageSecret : 'public-fixture-value', identity + ': opaque receiver got the exact selected or constant payload')
            assert.equal(await page.locator('#output').getAttribute('data-ptk-receiver-origin'), 'null', identity + ': receiver is opaque origin')
            assert.equal(await page.locator('#preview').getAttribute('sandbox'), 'allow-scripts', identity + ': receiver has no same-origin permission')
            if (challenge.id.includes('session-material')) assert.equal(await page.evaluate(() => localStorage.getItem('ptkAtomicMessageSession')), syntheticMessageSecret, identity + ': selected value was read from storage before send')
          }
          if (outboundChannelCases.has(challenge.id)) {
            assert.equal(await page.locator('#output').textContent(), variant === 'review' ? syntheticMessageSecret : 'public-fixture-value', identity + ': channel receiver got the selected or constant payload')
            if (challenge.id.endsWith('.btn-port')) {
              assert.equal(await page.locator('#output').getAttribute('data-ptk-receiver-origin'), 'null', identity + ': port receiver is opaque origin')
              assert.equal(await page.locator('#preview').getAttribute('sandbox'), 'allow-scripts', identity + ': port receiver has no same-origin permission')
            }
          }
          if (challenge.id === serviceWorkerCaseId) {
            const expectedScript = new URL(variant === 'review' ? './case-sw.js' : './fixed-sw.js', page.url()).href
            assert.equal(await page.locator('#output').getAttribute('data-ptk-registered-script'), expectedScript, identity + ': exact ServiceWorker script was registered')
          }
          if (challenge.id === workerImportCaseId) {
            const importCase = new URL(route, baseUrl + '/')
            importCase.searchParams.set('mode', 'import')
            importCase.searchParams.set('script', './imported.js')
            await page.goto(importCase.href, { waitUntil: 'domcontentloaded' })
            await page.locator('#run-case').click()
            await page.locator('#evidence[data-state="complete"]').waitFor()
            const expectedScript = new URL(variant === 'review' ? './imported.js' : './fixed-imported.js', importCase).href
            assert.equal(await page.locator('#output').getAttribute('data-ptk-imported-script'), expectedScript, identity + ': exact worker importScripts target')
            assert.equal(await page.locator('#output').textContent(), variant === 'review' ? 'selected-import' : 'safe-import', identity + ': imported script executed in Worker')
            rows.push({ id: challenge.id + '.import-variant', engine, variant, state: 'complete', message: 'Exact Worker importScripts target and response verified' })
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
    t.diagnostic(JSON.stringify({ scope: selectedIds.length ? 'selected-cases' : 'full-corpus', selectedCaseIds: selectedIds, actions: rows.length, complete: rows.filter(r => r.state === 'complete').length, unsupported: rows.filter(r => r.state === 'unsupported').length, permissionRequired: rows.filter(r => r.state === 'permission-required').length, nativePtkQualification: 'NOT_RUN' }))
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
