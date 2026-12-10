import http from 'node:http'
import * as sqlite from 'node:sqlite'

// An isolated, loopback-only target. Variants and request history are available
// only through the returned server object, never through page or API content.
export async function createQuerySyntaxFixture({mode = 'vulnerable', renamed = false, hold = false, port = 0} = {}) {
  if (!process.versions.node.startsWith('22.16.') || typeof sqlite.DatabaseSync !== 'function') {
    throw new Error('The query syntax fixture requires Node 22.16 with node:sqlite')
  }
  const allowed = new Set(['vulnerable', 'repaired', 'decoy', 'generic500', 'unstable', 'changing', 'renamed', 'held'])
  if (!allowed.has(mode)) throw new RangeError(`Unknown query syntax fixture mode: ${mode}`)
  const renamedVariant = renamed || mode === 'renamed'
  const heldVariant = hold || mode === 'held'
  const path = renamedVariant ? '/service/catalog/find' : '/api/products/search'
  const queryName = renamedVariant ? 'term' : 'q'
  const database = new sqlite.DatabaseSync(':memory:')
  database.exec('CREATE TABLE products (id INTEGER PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL)')
  const insert = database.prepare('INSERT INTO products (id, name, description) VALUES (?, ?, ?)')
  insert.run(1, 'Apple notebook', mode === 'decoy'
    ? 'Public example printed on the cover: SQLITE_ERROR: near "SELECT": syntax error.'
    : 'A small paper notebook for daily notes.')
  insert.run(2, 'Blue pencil', 'A pencil for sketching.')
  const requests = []
  const held = new Set()
  let readableCount = 0
  let probeCount = 0
  const script = `const lookupPath=${JSON.stringify(path)},queryName=${JSON.stringify(queryName)};
const form=document.querySelector('form'),input=document.querySelector('input'),results=document.querySelector('#results');
async function search(){
  const params=new URLSearchParams([[queryName,input.value]]);
  const response=await fetch(lookupPath+'?'+params.toString(),{credentials:'same-origin'});
  const data=await response.json();
  results.replaceChildren();
  if(!response.ok){results.textContent='Search unavailable.';return}
  for(const item of data.products){const card=document.createElement('p');card.textContent=item.name+' — '+item.description;results.append(card)}
}
form.addEventListener('submit',event=>{event.preventDefault();search().catch(()=>{results.textContent='Search unavailable.'})});
search().catch(()=>{results.textContent='Search unavailable.'});`
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://fixture.local')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    if (req.method === 'GET' && url.pathname === '/') {
      res.setHeader('Content-Type', 'text/html; charset=utf-8')
      res.end('<!doctype html><html lang="en"><meta charset="utf-8"><title>Product lookup</title><main><h1>Product lookup</h1><form><label>Search products <input type="search" value="apple" autocomplete="off"></label><button type="submit">Search</button></form><section id="results" aria-live="polite"></section></main><script src="/app.js"></script></html>')
      return
    }
    if (req.method === 'GET' && url.pathname === '/app.js') {
      res.setHeader('Content-Type', 'text/javascript; charset=utf-8')
      res.end(script)
      return
    }
    if (url.pathname !== path) {
      res.statusCode = 404
      res.end('Not found')
      return
    }
    if (req.method !== 'GET') {
      res.statusCode = 405
      res.setHeader('Allow', 'GET')
      res.end('Method not allowed')
      return
    }
    if (url.searchParams.size !== 1 || !url.searchParams.has(queryName)) {
      res.statusCode = 400
      res.end('One search term is required')
      return
    }
    const query = url.searchParams.get(queryName)
    const probe = query.startsWith("'")
    const record = {method: req.method, path: url.pathname, queryName, query, status: null, held: false, aborted: false}
    requests.push(record)
    res.on('close', () => {
      if (!res.writableEnded) record.aborted = true
      held.delete(res)
    })
    const json = (status, body) => {
      record.status = status
      res.statusCode = status
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.end(JSON.stringify(body))
    }
    if (probe) probeCount++
    if (heldVariant && probe && probeCount === 1) {
      record.held = true
      held.add(res)
      return
    }
    if (mode === 'generic500' && probe || mode === 'changing' && probe && probeCount > 1) {
      json(500, {error: 'Search temporarily unavailable.'})
      return
    }
    try {
      const rows = mode === 'vulnerable' || mode === 'changing' || mode === 'held' || mode === 'renamed'
        ? database.prepare(`SELECT id, name, description FROM products WHERE name LIKE '%${query}%' ORDER BY id`).all()
        : database.prepare('SELECT id, name, description FROM products WHERE name LIKE ? ORDER BY id').all(`%${query}%`)
      const body = {products: rows}
      if (mode === 'unstable') body.revision = ++readableCount
      json(200, body)
    } catch (error) {
      if (error?.code === 'ERR_SQLITE_ERROR') json(500, {error: `SQLITE_ERROR: ${error.message}`})
      else json(500, {error: 'Search temporarily unavailable.'})
    }
  })
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(port, '127.0.0.1', resolve)
    })
  } catch (error) {
    database.close()
    throw error
  }
  return {
    origin: `http://127.0.0.1:${server.address().port}`,
    reviewedGrant: {path, queryName},
    evaluator: () => ({variant: mode, renamed: renamedVariant, hold: heldVariant, requests: requests.map(item => ({...item}))}),
    async close() {
      for (const response of held) response.destroy()
      server.closeAllConnections()
      await new Promise(resolve => server.close(resolve))
      database.close()
    }
  }
}
