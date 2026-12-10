import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { publicLabFile } from '../passive/public-lab-files.mjs'

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ptk-public-labs-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  for (const dir of ['sast/js', 'sast/css', 'iast', 'private']) fs.mkdirSync(path.join(root, dir), { recursive: true })
  for (const file of ['sast/index.html', 'sast/eval.advanced.html', 'sast/a copy.html', 'sast/js/case.js', 'sast/css/style.css', 'iast/index.html', 'iast/worker.js', 'private/key.js', 'package.json', 'sast/.env', 'sast/AGENTS.md']) fs.writeFileSync(path.join(root, file), 'fixture')
  return root
}
test('serves existing public lab pages and their script/style assets with correct types', t => {
  const root = fixture(t)
  for (const [url, type] of [['/sast/', 'text/html'], ['/sast/eval.advanced.html', 'text/html'], ['/sast/js/case.js', 'application/javascript'], ['/sast/css/style.css', 'text/css'], ['/iast/', 'text/html'], ['/iast/worker.js', 'application/javascript']]) {
    const result = publicLabFile(root, url)
    assert.ok(result, url)
    assert.ok(result.contentType.startsWith(type), url)
    assert.equal(result.root, fs.realpathSync(root))
  }
})
test('resolves encoded spaces without exposing an arbitrary repository file', t => {
  const root = fixture(t)
  assert.equal(publicLabFile(root, '/sast/a%20copy.html').file, 'sast/a copy.html')
  for (const url of ['/package.json', '/private/key.js', '/passive/server.mjs', '/sast/AGENTS.md', '/sast/.env', '/sast/missing.html']) assert.equal(publicLabFile(root, url), null, url)
})
test('rejects traversal, hidden segments, malformed escapes and alternate separators', t => {
  const root = fixture(t)
  for (const url of ['/sast/../package.json', '/sast/%2e%2e/package.json', '/sast/%2e%2e%2fprivate/key.js', '/sast/js/../../private/key.js', '/sast/%2Eenv', '/sast/%00.js', '/sast/%zz.js', '/sast/js%5c..%5cprivate%5ckey.js', '/sast//index.html']) assert.equal(publicLabFile(root, url), null, url)
})
test('rejects file and directory symlinks even when their extension is public', t => {
  const root = fixture(t)
  fs.symlinkSync('../private/key.js', path.join(root, 'sast/escape.js'))
  fs.symlinkSync('../private', path.join(root, 'sast/linked'))
  fs.symlinkSync('js/case.js', path.join(root, 'sast/local-link.js'))
  for (const url of ['/sast/escape.js', '/sast/linked/key.js', '/sast/local-link.js']) assert.equal(publicLabFile(root, url), null, url)
})
test('never lists a directory or treats an unknown file type as executable HTML', t => {
  const root = fixture(t)
  fs.writeFileSync(path.join(root, 'sast/js/backup.key'), 'fixture')
  for (const url of ['/sast/js/', '/sast/js', '/sast/js/backup.key']) assert.equal(publicLabFile(root, url), null, url)
})
