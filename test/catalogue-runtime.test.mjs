import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import https from 'node:https'
import http from 'node:http'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const origin = 'http://127.0.0.1:41868'
const read = file => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'))
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))

test('the actual Node runtime serves every Advanced lab, family and focused backlink without exposing private files', { timeout: 60000 }, async t => {
  const child = spawn(process.execPath, ['passive/server.mjs'], {
    cwd: root,
    env: { ...process.env, PTK_PLAYGROUND_HOST: '127.0.0.1', PTK_PASSIVE_HTTP_PORT: '41868', PTK_PASSIVE_HTTPS_PORT: '41869' },
    stdio: ['ignore', 'pipe', 'pipe']
  })
  let log = ''
  child.stdout.on('data', b => { log = (log + b).slice(-2000) })
  child.stderr.on('data', b => { log = (log + b).slice(-2000) })
  try {
    let ready = false
    for (let i = 0; i < 100; i++) {
      if (child.exitCode !== null) throw Error('Runtime exited: ' + log)
      try { const response = await fetch(origin + '/healthz'); if (response.ok) { ready = true; break } } catch {}
      await pause(100)
    }
    assert.equal(ready, true, 'actual route-aware runtime must start')
    const advanced = read('catalog/challenges.json').challenges.filter(c => c.kind === 'advanced-lab')
    assert.equal(advanced.length, 78)
    for (const lab of advanced) {
      const url = new URL(lab.targets.review.route, origin + '/')
      assert.equal(url.origin, origin)
      const response = await fetch(url)
      assert.equal(response.status, 200, lab.id + ':' + url.pathname)
      const body = await response.text()
      if (/^(?:\.\/)?(?:sast|iast)\//.test(lab.targets.review.route) || /^\/(?:sast|iast)\//.test(lab.targets.review.route)) {
        assert.doesNotMatch(body, /data-family-directory=/, lab.id + ': Advanced must open its combined lab')
      }
      if (!/text\/html/.test(response.headers.get('content-type'))) continue
      for (const match of body.matchAll(/<(?:script|link)\b[^>]+(?:src|href)=["']([^"']+)["']/gi)) {
        const asset = new URL(match[1], url)
        assert.equal(asset.origin, origin, lab.id + ': dependency must be bundled')
        assert.equal((await fetch(asset, { method: 'HEAD' })).status, 200, lab.id + ':' + asset.pathname)
      }
    }
    const targetStatusCounts = {};
    const websocketRoutes = new Set(read('catalog/dast-contracts.json').contracts.filter(c => c.transport === 'websocket').map(c => c.route));
    const canonicalTargets = read('catalog/challenges.json').challenges.flatMap(challenge => Object.values(challenge.targets).map(target => ({ id: challenge.id, route: target.route })));
    assert.equal(canonicalTargets.length, 756);
    for (const target of canonicalTargets) {
      const targetUrl = new URL(target.route, origin + '/');
      if (websocketRoutes.has(targetUrl.pathname)) {
        const status = await new Promise((resolve, reject) => {
          const request = http.request(targetUrl, { headers: { Connection:'Upgrade', Upgrade:'websocket', 'Sec-WebSocket-Version':'13', 'Sec-WebSocket-Key':Buffer.alloc(16,7).toString('base64') } });
          request.on('upgrade',(response,socket)=>{socket.destroy();resolve(response.statusCode)});
          request.on('response',response=>{response.resume();response.on('end',()=>resolve(response.statusCode))});
          request.on('error',reject);request.setTimeout(5000,()=>request.destroy(Error('WebSocket upgrade timed out')));request.end();
        });
        assert.equal(status,101,target.id + ': actual WebSocket upgrade required');
        targetStatusCounts[status]=(targetStatusCounts[status]||0)+1;continue;
      }
      const response = await fetch(targetUrl, { redirect: 'manual' });
      await response.arrayBuffer();
      assert.notEqual(response.status, 404, target.id + ': dangling canonical target ' + target.route);
      assert.ok(response.status < 500, target.id + ': runtime error ' + target.route);
      targetStatusCounts[response.status] = (targetStatusCounts[response.status] || 0) + 1;
    }
    t.diagnostic(JSON.stringify({ canonicalTargets: canonicalTargets.length, targetStatusCounts, note: 'Reachability only; API authentication/method boundaries retain their status codes' }));
    const sources = read('catalog/source-ledger.json').sources.filter(s => s.role === 'legacy-aggregate' && s.canonicalPath && /^(?:sast|iast)\//.test(s.canonicalPath))
    for (const source of sources) {
      const response = await fetch(origin + '/' + source.canonicalPath)
      assert.equal(response.status, 200, source.canonicalPath)
      assert.match(await response.text(), /data-family-directory=/)
    }
    for (const catalog of ['catalog/sast-atomic.json', 'catalog/iast-atomic.json']) {
      for (const challenge of read(catalog).challenges) {
        for (const route of [challenge.reviewRoute, challenge.repairedRoute]) {
          const url = new URL(route, origin + '/')
          const response = await fetch(url)
          assert.equal(response.status, 200, challenge.id)
          const markup = await response.text()
          const href = markup.match(/href="([^"]+)"[^>]*>Open Advanced source</)?.[1]
          assert.ok(href, challenge.id + ': Advanced backlink missing')
          const source = new URL(href, url)
          assert.equal(source.origin, origin)
          assert.equal(source.hash, '', challenge.id + ': Advanced navigation must not seed an executable hash source');
          assert.ok(!source.pathname.includes('//'), challenge.id + ': duplicate path slash')
          assert.equal((await fetch(source, { method: 'HEAD' })).status, 200, challenge.id + ': broken Advanced backlink')
        }
      }
    }
    for (const route of ['/package.json', '/passive/server.mjs', '/passive/public-lab-files.mjs', '/scripts/build-canonical-catalog.mjs', '/.env', '/.codex/AGENTS.md', '/sast/.env', '/sast/%2e%2e%2fpackage.json', '/iast/%2e%2e%2fpassive/server.mjs']) {
      assert.notEqual((await fetch(origin + route)).status, 200, 'private/traversal URL must not be served: ' + route)
    }
    const canary = 'fixture-only-private-value'
    const response = await fetch(origin + '/api/echo', { method: 'POST', headers: { authorization: canary, cookie: canary }, body: canary })
    assert.equal(response.status, 200)
    const body = await response.text()
    assert.equal(JSON.parse(body).fixture, 'source-inspection')
    assert.ok(!body.includes(canary), 'source-inspection receiver must not reflect submitted credentials/data')
    const preflight = await fetch(origin + '/api/forward', { method:'OPTIONS', headers:{ Origin:'http://localhost:41868', 'Access-Control-Request-Method':'GET', 'Access-Control-Request-Headers':'Authorization' } });
    assert.equal(preflight.status,204);
    assert.equal(preflight.headers.get('access-control-allow-origin'),'http://localhost:41868');
    assert.equal(preflight.headers.get('access-control-allow-credentials'),null);
    for(const untrusted of ['https://example.org','http://localhost:9999','http://localhost:41868.evil.example']) {
      const response = await fetch(origin + '/api/forward',{method:'OPTIONS',headers:{Origin:untrusted}});
      assert.equal(response.status,405);assert.equal(response.headers.get('access-control-allow-origin'),null);
    }
    assert.equal((await fetch(origin + '/api/echo', { method: 'DELETE' })).status, 405)
    assert.equal((await fetch(origin + '/api/echo', { method: 'POST', body: 'x'.repeat(8193) })).status, 413)
    assert.equal((await fetch(origin + '/api/not-a-lab')).status, 404)
    assert.equal((await fetch(origin + '/api/labs/me')).status, 401, 'existing authentication must retain precedence')
    const tls = await new Promise((resolve, reject) => {
      const req = https.get('https://127.0.0.1:41869/sast/eval.advanced.html', { rejectUnauthorized: false }, res => { res.resume(); res.on('end', () => resolve(res.statusCode)) })
      req.setTimeout(5000, () => req.destroy(Error('local HTTPS test timed out')))
      req.once('error', reject)
    })
    assert.equal(tls, 200, 'same lab must be served over the actual HTTPS runtime')
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      const exited = new Promise(resolve => child.once('exit', resolve))
      child.kill('SIGTERM')
      await Promise.race([exited, pause(3000)])
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
    }
  }
})
