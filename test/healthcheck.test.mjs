import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import test from 'node:test'
import { checkRuntimeHealth, probeHealth } from '../passive/healthcheck.mjs'

const healthy = (protocol) => ({ ok: true, service: 'owasp-ptk-playground', mode: 'route-aware', protocol, httpsAvailable: true })

// These transports simulate responses without opening sockets or listeners.
function responseTransport(payload, { statusCode = 200, neverRespond = false } = {}) {
  const calls = []
  return { calls, request(options, callback) {
    calls.push(options)
    const request = new EventEmitter()
    request.destroy = (error) => { request.emit('error', error); return request }
    request.end = () => {
      if (neverRespond) return
      queueMicrotask(() => {
        const response = new EventEmitter()
        response.statusCode = statusCode
        response.resume = () => {}
        callback(response)
        const body = typeof payload === 'string' ? payload : JSON.stringify(payload)
        response.emit('data', Buffer.from(body))
        response.emit('end')
      })
    }
    return request
  } }
}

test('runtime health accepts only the exact HTTP and HTTPS contracts on configured ports', async () => {
  const calls = []
  await checkRuntimeHealth({ httpPort: 13080, httpsPort: 13443, probe: async (request) => {
    calls.push(request)
    return healthy(request.protocol.slice(0, -1))
  } })
  assert.deepEqual(calls, [{ protocol: 'http:', port: 13080, timeoutMs: 2000 }, { protocol: 'https:', port: 13443, timeoutMs: 2000 }])
})

for (const change of [
  { service: 'another-http-service' }, { mode: 'static' }, { protocol: 'https' }, { ok: false }
]) test(`HTTP 200 is insufficient when runtime identity differs: ${JSON.stringify(change)}`, async () => {
  await assert.rejects(checkRuntimeHealth({ probe: async ({ protocol }) => ({ ...healthy(protocol.slice(0, -1)), ...(protocol === 'http:' ? change : {}) }) }), /runtime health contract failed/)
})

test('HTTP 200 advertising disabled HTTPS is unhealthy', async () => {
  await assert.rejects(checkRuntimeHealth({ probe: async ({ protocol }) => ({ ...healthy(protocol.slice(0, -1)), httpsAvailable: false }) }), /runtime health contract failed/)
})

test('healthy HTTP cannot hide an unavailable HTTPS listener', async () => {
  await assert.rejects(checkRuntimeHealth({ probe: async ({ protocol }) => {
    if (protocol === 'https:') throw new Error('HTTPS listener refused connection')
    return healthy('http')
  } }), /HTTPS listener refused connection/)
})

test('HTTPS must independently identify its own protocol and service', async () => {
  await assert.rejects(checkRuntimeHealth({ probe: async ({ protocol }) => healthy(protocol === 'https:' ? 'http' : 'http') }), /https: runtime health contract failed/)
})

test('actual probes stay on loopback and scope self-signed TLS allowance to HTTPS', async () => {
  const insecureBefore = process.env.NODE_TLS_REJECT_UNAUTHORIZED
  const http = responseTransport(healthy('http'))
  const https = responseTransport(healthy('https'))
  await checkRuntimeHealth({ probe: (options) => probeHealth({ ...options, transport: options.protocol === 'https:' ? https : http }) })
  assert.deepEqual(http.calls, [{ hostname: '127.0.0.1', port: 3080, path: '/healthz', method: 'GET' }])
  assert.deepEqual(https.calls, [{ hostname: '127.0.0.1', port: 3443, path: '/healthz', method: 'GET', rejectUnauthorized: false }])
  assert.equal(process.env.NODE_TLS_REJECT_UNAUTHORIZED, insecureBefore)
})

test('probe rejects non-200, malformed and excessive health responses', async () => {
  for (const [payload, options, error] of [
    [healthy('http'), { statusCode: 503 }, /HTTP 503/],
    ['not JSON', {}, /invalid JSON/],
    ['x'.repeat(8193), {}, /too large/]
  ]) await assert.rejects(probeHealth({ protocol: 'http:', port: 3080, transport: responseTransport(payload, options) }), error)
})

test('probe has a total deadline even when its listener never responds', async () => {
  await assert.rejects(probeHealth({ protocol: 'https:', port: 3443, timeoutMs: 10, transport: responseTransport(null, { neverRespond: true }) }), /timed out/)
})

test('invalid configured ports fail before any request', async () => {
  for (const port of [0, 65536, Number.NaN]) {
    await assert.rejects(checkRuntimeHealth({ httpPort: port, probe: () => assert.fail('must not request') }), /Invalid runtime health port/)
  }
})
