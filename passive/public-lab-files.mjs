import fs from 'node:fs'
import path from 'node:path'

const types = new Map([
  ['.html', 'text/html; charset=utf-8'], ['.htm', 'text/html; charset=utf-8'],
  ['.js', 'application/javascript; charset=utf-8'], ['.mjs', 'application/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'], ['.json', 'application/json; charset=utf-8'],
  ['.map', 'application/json; charset=utf-8'], ['.txt', 'text/plain; charset=utf-8'],
  ['.svg', 'image/svg+xml'], ['.png', 'image/png'], ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'], ['.gif', 'image/gif'], ['.ico', 'image/x-icon'],
  ['.wasm', 'application/wasm']
])

// Only the two intentionally public lab trees. Explicit runtime/API routes win.
export function publicLabFile(root, pathname) {
  if (typeof pathname !== 'string' || !/^\/(?:sast|iast)\//.test(pathname)) return null
  let decoded
  try { decoded = decodeURIComponent(pathname) } catch { return null }
  if (decoded.includes('\0') || decoded.includes('\\')) return null
  const segments = decoded.slice(1).split('/')
  if (segments.some(segment => segment.startsWith('.') || (!segment && segment !== segments.at(-1)))) return null
  if (!['sast', 'iast'].includes(segments[0])) return null
  if (!segments.at(-1)) segments[segments.length - 1] = 'index.html'
  if (segments.some(segment => !segment)) return null
  const contentType = types.get(path.extname(segments.at(-1)).toLowerCase())
  if (!contentType) return null
  const base = path.resolve(root)
  let candidate = base
  try {
    for (const segment of segments) {
      candidate = path.join(candidate, segment)
      if (fs.lstatSync(candidate).isSymbolicLink()) return null
    }
    if (!fs.statSync(candidate).isFile()) return null
    const real = fs.realpathSync(candidate)
    const tree = fs.realpathSync(path.join(base, segments[0]))
    if (!real.startsWith(tree + path.sep)) return null
    return { file: path.relative(base, real), root: base, contentType }
  } catch (error) {
    if (['ENOENT', 'ENOTDIR', 'EACCES', 'ELOOP'].includes(error.code)) return null
    throw error
  }
}
