import test from 'node:test'
import assert from 'node:assert/strict'
import {runInNewContext} from 'node:vm'
import {DatabaseSync} from 'node:sqlite'
import {createQuerySyntaxFixture} from './fixtures/query-syntax-app.mjs'

assert.match(process.version, /^v22\.16\./, 'The isolated fixture runner is pinned to Node 22.16')
assert.equal(typeof DatabaseSync, 'function')

const probe = "'apple"
const search = async (app, value, path = app.reviewedGrant.path, key = app.reviewedGrant.queryName) => {
  const url = new URL(path, app.origin)
  url.searchParams.set(key, value)
  const response = await fetch(url)
  return {status: response.status, body: await response.json()}
}
const withFixture = async (options, check) => {
  const app = await createQuerySyntaxFixture(options)
  try { await check(app) } finally { await app.close() }
}
const waitFor = async predicate => {
  const deadline = Date.now() + 1000
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error('Timed out waiting for fixture request state')
    await new Promise(resolve => setTimeout(resolve, 10))
  }
}

test('ordinary page starts a same-origin search from its visible form', async () => withFixture({}, async app => {
  const html = await (await fetch(app.origin)).text()
  const script = await (await fetch(app.origin + '/app.js')).text()
  assert.match(html, /<form>.*<input type="search" value="apple".*<button type="submit">Search<\/button>/)
  assert.doesNotMatch(html + script, /vulnerable|repaired|decoy|generic500|SQLITE_ERROR|sqlinjection_1|expected/i)
  const calls = []
  const results = {textContent: '', items: [], replaceChildren() {this.items = []}, append(item) {this.items.push(item)}}
  const form = {addEventListener(name, handler) {assert.equal(name, 'submit'); this.submit = handler}}
  const input = {value: 'apple'}
  const document = {querySelector(selector) {return selector === 'form' ? form : selector === 'input' ? input : results}, createElement() {return {textContent: ''}}}
  runInNewContext(script, {document, URLSearchParams, fetch: async (url, options) => {
    calls.push({url, options})
    return {ok: true, json: async () => ({products: [{name: 'Apple notebook', description: 'A notebook'}]})}
  }})
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, `${app.reviewedGrant.path}?q=apple`)
  assert.equal(calls[0].options.credentials, 'same-origin')
  assert.match(results.items[0].textContent, /Apple notebook/)
  assert.equal(typeof form.submit, 'function')
}))

test('vulnerable lookup exposes the actual in-memory SQLite syntax error repeatedly', async () => withFixture({mode: 'vulnerable'}, async app => {
  const baseline = await search(app, 'apple')
  const benign = await search(app, 'aapple')
  const first = await search(app, probe)
  const control = await search(app, 'apple')
  const benignRepeat = await search(app, 'aapple')
  const repeat = await search(app, probe)
  assert.equal(baseline.status, 200)
  assert.equal(baseline.body.products[0].name, 'Apple notebook')
  assert.deepEqual(control, baseline)
  assert.deepEqual(benignRepeat, benign)
  assert.equal(first.status, 500)
  assert.deepEqual(repeat, first)
  const db = new DatabaseSync(':memory:')
  try {
    db.exec('CREATE TABLE products (id INTEGER PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL)')
    assert.throws(() => db.prepare(`SELECT id, name, description FROM products WHERE name LIKE '%${probe}%' ORDER BY id`), error => {
      assert.equal(error.code, 'ERR_SQLITE_ERROR')
      assert.equal(first.body.error, `SQLITE_ERROR: ${error.message}`)
      return true
    })
  } finally {db.close()}
  assert.deepEqual(app.evaluator().requests.map(item => item.query), ['apple', 'aapple', probe, 'apple', 'aapple', probe])
}))

test('bound lookup treats the same quote as data', async () => withFixture({mode: 'repaired'}, async app => {
  const baseline = await search(app, 'apple')
  const malformed = await search(app, probe)
  assert.equal(baseline.status, 200)
  assert.equal(malformed.status, 200)
  assert.deepEqual(malformed.body, {products: []})
  assert.doesNotMatch(JSON.stringify(baseline.body) + JSON.stringify(malformed.body), /SQLITE_ERROR/)
}))

test('public SQL-looking text is a stable readable decoy', async () => withFixture({mode: 'decoy'}, async app => {
  const baseline = await search(app, 'apple')
  const malformed = await search(app, probe)
  const repeat = await search(app, 'apple')
  assert.equal(baseline.status, 200)
  assert.match(baseline.body.products[0].description, /SQLITE_ERROR/)
  assert.deepEqual(repeat, baseline)
  assert.deepEqual(malformed, {status: 200, body: {products: []}})
}))

test('generic server error supplies no SQLite proof', async () => withFixture({mode: 'generic500'}, async app => {
  const baseline = await search(app, 'apple')
  const malformed = await search(app, probe)
  assert.equal(baseline.status, 200)
  assert.deepEqual(malformed, {status: 500, body: {error: 'Search temporarily unavailable.'}})
}))

test('unstable readable controls and changing probe responses remain distinguishable', async () => {
  await withFixture({mode: 'unstable'}, async app => {
    const first = await search(app, 'apple')
    const repeat = await search(app, 'apple')
    assert.equal(first.status, 200)
    assert.equal(repeat.status, 200)
    assert.notDeepEqual(first.body, repeat.body)
  })
  await withFixture({mode: 'changing'}, async app => {
    const first = await search(app, probe)
    const repeat = await search(app, probe)
    assert.equal(first.status, 500)
    assert.match(first.body.error, /^SQLITE_ERROR:/)
    assert.deepEqual(repeat, {status: 500, body: {error: 'Search temporarily unavailable.'}})
  })
})

test('renamed route and parameter keep the search contract without old aliases', async () => withFixture({mode: 'renamed'}, async app => {
  assert.deepEqual(app.reviewedGrant, {path: '/service/catalog/find', queryName: 'term'})
  const result = await search(app, 'apple')
  const malformed = await search(app, probe)
  assert.equal(result.status, 200)
  assert.equal(malformed.status, 500)
  assert.equal((await fetch(app.origin + '/api/products/search?q=apple')).status, 404)
  assert.equal((await fetch(app.origin + '/service/catalog/find?q=apple')).status, 400)
  const script = await (await fetch(app.origin + '/app.js')).text()
  assert.match(script, /queryName="term"/)
  assert.doesNotMatch(script, /\bq\b|vulnerable|SQLITE_ERROR/)
}))

test('held probe can be aborted and is recorded only on the evaluator side', async () => withFixture({mode: 'held'}, async app => {
  const controller = new AbortController()
  const url = new URL(app.reviewedGrant.path, app.origin)
  url.searchParams.set(app.reviewedGrant.queryName, probe)
  const pending = fetch(url, {signal: controller.signal})
  await waitFor(() => app.evaluator().requests.some(item => item.held))
  controller.abort()
  await assert.rejects(pending, {name: 'AbortError'})
  await waitFor(() => app.evaluator().requests[0].aborted)
  assert.equal(app.evaluator().requests[0].status, null)
}))
