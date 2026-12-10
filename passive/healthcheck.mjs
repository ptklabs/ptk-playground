import http from 'node:http'
import https from 'node:https'
import { pathToFileURL } from 'node:url'

// Container-only loopback probes. The self-signed TLS exception belongs to this
// one HTTPS request; it never changes Node's global TLS configuration.
export function probeHealth({ protocol, port, timeoutMs = 2000, transport = protocol === 'https:' ? https : http }) {
  return new Promise((resolve, reject) => {
    let timer
    let settled = false
    const finish = (error, payload) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (error) reject(error)
      else resolve(payload)
    }
    const request = transport.request({
      hostname: '127.0.0.1', port, path: '/healthz', method: 'GET',
      ...(protocol === 'https:' ? { rejectUnauthorized: false } : {})
    }, (response) => {
      if (response.statusCode !== 200) {
        response.resume()
        finish(new Error(`${protocol} health returned HTTP ${response.statusCode}`))
        return
      }
      const chunks = []
      let bytes = 0
      response.on('data', (chunk) => {
        bytes += chunk.length
        if (bytes > 8192) {
          request.destroy(new Error(`${protocol} health response is too large`))
          return
        }
        chunks.push(chunk)
      })
      response.once('error', finish)
      response.once('end', () => {
        try { finish(null, JSON.parse(Buffer.concat(chunks).toString('utf8'))) }
        catch { finish(new Error(`${protocol} health returned invalid JSON`)) }
      })
    })
    request.once('error', finish)
    timer = setTimeout(() => request.destroy(new Error(`${protocol} health timed out`)), timeoutMs)
    request.end()
  })
}

export async function checkRuntimeHealth({
  httpPort = Number(process.env.PTK_PASSIVE_HTTP_PORT || 3080),
  httpsPort = Number(process.env.PTK_PASSIVE_HTTPS_PORT || 3443),
  timeoutMs = 2000,
  probe = probeHealth
} = {}) {
  for (const port of [httpPort, httpsPort]) {
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid runtime health port')
  }
  const protocols = ['http:', 'https:']
  const payloads = await Promise.all([httpPort, httpsPort].map((port, index) => probe({ protocol: protocols[index], port, timeoutMs })))
  payloads.forEach((payload, index) => {
    const expected = { ok: true, service: 'owasp-ptk-playground', mode: 'route-aware', protocol: protocols[index].slice(0, -1), httpsAvailable: true }
    if (!payload || Object.entries(expected).some(([key, value]) => payload[key] !== value)) {
      throw new Error(`${protocols[index]} runtime health contract failed`)
    }
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  checkRuntimeHealth().catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
}
