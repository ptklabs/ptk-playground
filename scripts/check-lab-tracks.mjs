import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const required = ['jwt', 'xss', 'sql', 'access-control', 'browser-context']

export function validateLabTracks(tracks, catalog, exists = (relative) => fs.existsSync(path.join(root, relative))) {
  assert.equal(tracks.schema, 'owasp-ptk-playground-lab-tracks/v1')
  assert.equal(tracks.version, 1)
  assert.ok(Array.isArray(tracks.tracks))
  assert.deepEqual(tracks.tracks.map((track) => track.id), required, 'five stable public category routes and ordering')
  assert.equal(new Set(tracks.tracks.map((track) => track.id)).size, tracks.tracks.length)
  const byId = new Map(catalog.challenges.map((challenge) => [challenge.id, challenge]))

  for (const track of tracks.tracks) {
    assert.deepEqual(Object.keys(track).sort(), ['challengeIds', 'id', 'summary', 'title'], `${track.id}: overlay fields only`)
    assert.match(track.title, /\S/, `${track.id}: title`)
    assert.match(track.summary, /\S/, `${track.id}: summary`)
    assert.ok(Array.isArray(track.challengeIds) && track.challengeIds.length >= 2, `${track.id}: at least two cases`)
    assert.equal(new Set(track.challengeIds).size, track.challengeIds.length, `${track.id}: duplicate case`)
    assert.ok(exists(`labs/${track.id}/index.html`), `${track.id}: category page`)
    for (const id of track.challengeIds) {
      const challenge = byId.get(id)
      assert.ok(challenge, `${track.id}: unknown canonical challenge ${id}`)
      assert.ok(challenge.targets?.review?.route?.startsWith('./'), `${id}: local review route`)
      assert.ok(challenge.targets?.repaired?.route?.startsWith('./'), `${id}: local repaired route`)
      const guide = challenge.guidance?.route
      assert.ok(guide?.startsWith('./campaigns/') && guide.endsWith('/'), `${id}: local guide route`)
      assert.ok(exists(`${guide.slice(2)}index.html`), `${id}: guide page exists`)
    }
  }
  return { tracks: tracks.tracks.length, memberships: tracks.tracks.reduce((n, track) => n + track.challengeIds.length, 0) }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const tracks = JSON.parse(fs.readFileSync(path.join(root, 'catalog/lab-tracks.json'), 'utf8'))
  const catalog = JSON.parse(fs.readFileSync(path.join(root, 'catalog/challenges.json'), 'utf8'))
  console.log(JSON.stringify(validateLabTracks(tracks, catalog)))
}
