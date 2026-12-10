#!/usr/bin/env node
// Copy separately reviewed late evidence without changing the immutable candidate checksums.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {fileHash,HASH} from './image-release.mjs'
const version=process.env.RELEASE_VERSION
assert.match(version||'',/^\d+\.\d+\.\d+(?:-rc\.\d+)?$/)
const review=JSON.parse(fs.readFileSync('release/image-review.json'))
for(const arch of ['amd64','arm64']){
 const item=review.images.find(value=>value.platform==='linux/'+arch)
 assert.ok(item,'reviewed platform missing')
 const source='release/evidence/'+arch,destination='candidates/candidate-'+version+'-'+arch
 async function copy(name,expectedHash){
  assert.match(name,/^[A-Za-z0-9][A-Za-z0-9.-]*\.json$/)
  assert.match(expectedHash||'',HASH)
  const file=path.join(source,name),stat=fs.lstatSync(file)
  assert.ok(stat.isFile()&&!stat.isSymbolicLink(),'regular owner evidence file required')
  assert.equal(await fileHash(file),expectedHash,'owner evidence differs from selected review')
  const target=path.join(destination,name)
  if(fs.existsSync(target))assert.equal(await fileHash(target),expectedHash,'candidate evidence differs from late proof')
  else fs.copyFileSync(file,target,fs.constants.COPYFILE_EXCL)
 }
 await copy('machine-check.json',item.machineCheckSha256)
 await copy('offline-rehearsal.json',item.offlineRehearsalSha256)
 if(item.componentAbsenceSha256){
  await copy('component-absence.json',item.componentAbsenceSha256)
  const proof=JSON.parse(fs.readFileSync(path.join(source,'component-absence.json')))
  await copy(proof.inventoryFile,proof.inventorySha256)
 }
}
