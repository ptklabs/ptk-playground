import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const featured = new Set(['idor-read', 'support-widget', 'transient-route-notice', 'on-demand-analytics'])
const kinds = new Set(['verified-exploit', 'verified-observation', 'unverified'])

export function validateLabGuides(overlay, tracks, catalog, exists = (relative) => fs.existsSync(path.join(root, relative))) {
  assert.deepEqual(Object.keys(overlay).sort(), ['groups', 'guides', 'schema', 'version'])
  assert.equal(overlay.schema, 'owasp-ptk-playground-lab-guides/v1')
  assert.equal(overlay.version, 1)
  assert.ok(Array.isArray(overlay.groups) && Array.isArray(overlay.guides))
  const memberships = new Map()
  for (const track of tracks.tracks) for (const id of track.challengeIds) {
    if (!memberships.has(id)) memberships.set(id, new Set())
    memberships.get(id).add(track.id)
  }
  const canonical = new Set(catalog.challenges.map((challenge) => challenge.id))
  const groupById = new Map()
  for (const group of overlay.groups) {
    assert.deepEqual(Object.keys(group).sort(), ['id', 'title', 'trackId'], 'group fields')
    assert.match(group.id, /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/, 'stable group ID')
    assert.ok(!groupById.has(group.id), `duplicate group ${group.id}`)
    assert.ok(tracks.tracks.some((track) => track.id === group.trackId), `unknown group track ${group.trackId}`)
    assert.match(group.title, /\S/, `${group.id}: title`)
    groupById.set(group.id, group)
  }
  const usedGroups = new Set()
  const seen = new Set()
  for (const guide of overlay.guides) {
    const keys = ['challengeId', 'fixtureKind', 'fixtureTest', 'groupIds']
    if (featured.has(guide.challengeId)) keys.push('baseline', 'prerequisite', 'reset')
    assert.deepEqual(Object.keys(guide).sort(), keys.sort(), `${guide.challengeId}: presentation-only fields`)
    assert.ok(memberships.has(guide.challengeId) && canonical.has(guide.challengeId), `unknown lab ${guide.challengeId}`)
    assert.ok(!seen.has(guide.challengeId), `duplicate lab ${guide.challengeId}`)
    seen.add(guide.challengeId)
    assert.ok(kinds.has(guide.fixtureKind), `${guide.challengeId}: fixture kind`)
    assert.match(guide.fixtureTest, /^test\/[a-z0-9-]+\.browser\.test\.mjs$/, `${guide.challengeId}: public browser test`)
    assert.ok(exists(guide.fixtureTest), `${guide.challengeId}: missing browser test`)
    assert.deepEqual(Object.keys(guide.groupIds).sort(), [...memberships.get(guide.challengeId)].sort(), `${guide.challengeId}: exact track membership`)
    for (const [trackId, groupId] of Object.entries(guide.groupIds)) {
      assert.equal(groupById.get(groupId)?.trackId, trackId, `${guide.challengeId}: invalid group ${groupId}`)
      usedGroups.add(groupId)
    }
    if (featured.has(guide.challengeId)) for (const field of ['prerequisite', 'baseline', 'reset']) {
      assert.match(guide[field], /\S/, `${guide.challengeId}: ${field}`)
    }
  }
  assert.deepEqual([...seen].sort(), [...memberships.keys()].sort(), 'exact P01 lab membership')
  assert.deepEqual([...usedGroups].sort(), [...groupById.keys()].sort(), 'no unused groups')
  return { groups: overlay.groups.length, guides: overlay.guides.length, unverified: overlay.guides.filter((guide) => guide.fixtureKind === 'unverified').length }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'))
  console.log(JSON.stringify(validateLabGuides(read('catalog/lab-guides.json'), read('catalog/lab-tracks.json'), read('catalog/challenges.json'))))
}
