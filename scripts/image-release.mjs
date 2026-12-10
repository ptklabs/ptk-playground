#!/usr/bin/env node
// Offline candidate/review accounting. This file never pushes an image.
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import {pipeline} from 'node:stream/promises'
import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'

import {verifySecretEvidence, verifyCriticalComponentEvidence} from './image-security-evidence.mjs'

export const PLATFORMS = ['linux/amd64', 'linux/arm64']
export const HASH = /^[a-f0-9]{64}$/
export const SHA = /^[a-f0-9]{40}$/
export const VERSION = /^\d+\.\d+\.\d+(?:-rc\.\d+)?$/
export const jsonRecord = value => JSON.stringify(value,null,2)+'\n'
export function checksumDocument(entries) {
  return entries.map(entry => {
    assert.match(entry.sha256,HASH)
    assert.match(entry.file,/^[a-zA-Z0-9.-]+$/)
    return entry.sha256+'  '+entry.file+'\n'
  }).join('')
}

const requiredFiles = ['image.tar.gz', 'image.spdx.json', 'cves.json', 'metadata.json']
export const sha256 = value => crypto.createHash('sha256').update(value).digest('hex')
export async function fileHash(file) {
  const digest = crypto.createHash('sha256')
  await pipeline(fs.createReadStream(file), digest)
  return digest.digest('hex')
}
const jsonFile = file => JSON.parse(fs.readFileSync(file, 'utf8'))

const severityRank={UNSPECIFIED:0,UNKNOWN:0,LOW:1,MEDIUM:2,HIGH:3,CRITICAL:4}
function conservativeEntries(entries) {
  const unique=new Map()
  for(const entry of entries){
    const key=entry.id+'|'+entry.purl,previous=unique.get(key)
    if(!previous||severityRank[entry.severity]>severityRank[previous.severity])unique.set(key,entry)
  }
  return [...unique.values()].sort((a,b)=>(a.id+a.purl).localeCompare(b.id+b.purl))
}

export function vulnerabilityEntries(document) {
  if (document.SchemaVersion === 2) {
    assert.equal(document.ArtifactType, 'container_image', 'container-image scan required')
    assert.ok(Array.isArray(document.Results) && document.Results.length > 0, 'Trivy scan results missing')
    assert.ok(![document,...document.Results].some(result=>result.Error||(Array.isArray(result.Errors)?result.Errors.length:result.Errors)),'Trivy scan error/incomplete result')
    assert.equal(document.Metadata?.OS?.Family,'debian','Debian OS vulnerability coverage missing')
    assert.match(String(document.Metadata?.OS?.Name||''),/^12(?:\.\d+)*$/,'Bookworm OS vulnerability coverage missing')
    assert.ok(document.Results.some(result=>result.Class==='os-pkgs'&&result.Type==='debian'),'Debian OS vulnerability result missing')
    const entries = []
    for (const result of document.Results) {
      for (const vulnerability of result.Vulnerabilities || []) {
        const severity = String(vulnerability.Severity || '').toUpperCase()
        assert.ok(['CRITICAL','HIGH','MEDIUM','LOW','UNKNOWN'].includes(severity), 'unknown vulnerability severity')
        assert.ok(vulnerability.VulnerabilityID && /^pkg:/.test(vulnerability.PkgIdentifier?.PURL || ''), 'vulnerability/package identity missing')
        entries.push({id:vulnerability.VulnerabilityID,purl:vulnerability.PkgIdentifier.PURL,severity})
      }
    }
    return conservativeEntries(entries)
  }
  assert.equal(document.version, '2.1.0', 'SARIF 2.1.0 or Trivy JSON schema2 required')
  assert.ok(document.runs?.length > 0, 'scan runs missing')
  const entries = []
  for (const run of document.runs) {
    assert.ok(run.tool?.driver?.name && Array.isArray(run.tool.driver.rules) && Array.isArray(run.results), 'scan result/rule arrays missing')
    for (const result of run.results) {
      const rule = Number.isInteger(result.ruleIndex) ? run.tool.driver.rules[result.ruleIndex] : run.tool.driver.rules.find(item => item.id === result.ruleId)
      assert.ok(rule && rule.id === result.ruleId, 'scan rule identity mismatch')
      const severity = String(rule.properties?.cvssV3_severity || '').toUpperCase()
      assert.ok(['CRITICAL','HIGH','MEDIUM','LOW','UNSPECIFIED'].includes(severity), 'unknown severity: ' + result.ruleId)
      const purls = rule.properties?.purls
      assert.ok(Array.isArray(purls) && purls.length > 0 && purls.every(purl => /^pkg:/.test(purl)), 'package identity missing')
      for (const purl of purls) entries.push({id: rule.id, purl, severity})
    }
  }
  return conservativeEntries(entries)
}

function regularReceipt(directory,file,expectedHash) {
  assert.match(expectedHash||'',HASH,file+' reviewed hash missing')
  const full=path.join(directory,file)
  assert.ok(fs.lstatSync(full).isFile()&&!fs.lstatSync(full).isSymbolicLink(),file+' must be a regular file')
  assert.ok(fs.statSync(full).size<=100000,file+' exceeds receipt size bound')
  const bytes=fs.readFileSync(full)
  assert.equal(sha256(bytes),expectedHash,file+' reviewed hash mismatch')
  return JSON.parse(bytes)
}
export function verifyMachineAndOffline(bundle,item,now=Date.now(),{offlineRequired=true}={}){
  const machine=regularReceipt(bundle.directory,'machine-check.json',item.machineCheckSha256)
  assert.equal(machine.schema,'ptk-playground-machine-check/v1')
  for(const key of ['status','nativePlatformConsistency','strictBothPortHealth','isolation','cleanup'])assert.equal(machine[key],'PASS','machine '+key+' not passed')
  assert.equal(machine.phase,'complete','machine check incomplete')
  assert.equal(machine.imageId,bundle.metadata.imageId,'machine receipt image differs')
  assert.equal(machine.expectedImageId,bundle.metadata.imageId,'machine expected image differs')
  assert.equal(machine.platform,bundle.metadata.platform,'machine receipt platform differs')
  const arch=bundle.metadata.platform.split('/')[1]
  assert.equal(machine.engineOs,'linux','machine engine must be Linux')
  for(const key of ['hostArchitecture','engineArchitecture','runtimeArchitecture'])assert.equal(machine[key],arch,'machine '+key+' differs')
  const start=Date.parse(machine.startedAt),finish=Date.parse(machine.finishedAt)
  assert.ok(Number.isFinite(start)&&Number.isFinite(finish)&&finish>=start&&finish<=now,'machine measurement times invalid')
  assert.equal(machine.waitBudgetSecondsPerStart,90)
  for(const key of ['coldHealthySeconds','restartHealthySeconds'])assert.ok(Number.isFinite(machine[key])&&machine[key]>=0&&machine[key]<=90,'machine '+key+' outside tested budget')
  for(const key of ['sourceCheckoutRequired','pullAttempted','loadAttempted','buildAttempted','dependencyInstallAttempted'])assert.equal(machine[key],false,'machine '+key+' violates source-free check')
  if(!offlineRequired){
    assert.ok(item.offlineRehearsalSha256==null,'excluded offline validation must not claim a witness receipt')
    return {machine,witness:null,offlineValidation:'NOT_REQUIRED_BY_OWNER'}
  }
  const witness=regularReceipt(bundle.directory,'offline-rehearsal.json',item.offlineRehearsalSha256)
  assert.equal(witness.schema,'ptk-playground-offline-rehearsal/v1')
  assert.equal(witness.status,'PASS','offline rehearsal not passed')
  assert.equal(witness.witnessType,'human','offline disconnection must have an explicit human witness')
  assert.ok(typeof witness.witnessedBy==='string'&&witness.witnessedBy.trim(),'offline witness missing')
  const witnessedAt=Date.parse(witness.witnessedAt)
  assert.ok(Number.isFinite(witnessedAt)&&witnessedAt>=finish&&witnessedAt<=now,'offline witness time invalid')
  assert.equal(witness.imageId,bundle.metadata.imageId,'offline witness image differs')
  assert.equal(witness.platform,bundle.metadata.platform,'offline witness platform differs')
  assert.equal(witness.machineReceiptSha256,item.machineCheckSha256,'offline witness machine receipt differs')
  for(const key of ['internetPhysicallyDisconnected','sourceCheckoutAbsent'])assert.equal(witness[key],true,'offline '+key+' not witnessed')
  for(const key of ['dependencyInstallAttempted','imageBuildAttempted','registryLoginRequired'])assert.equal(witness[key],false,'offline '+key+' violates source-free exercise')
  assert.equal(witness.cleanup,'PASS','offline cleanup not passed')
  assert.ok(Array.isArray(witness.cases)&&witness.cases.length===4,'four offline case outcomes required')
  assert.deepEqual(witness.cases.map(entry=>entry.id).sort(),['on-demand-analytics','saved-workspace','stored-xss','support-widget'],'offline case identity differs')
  for(const entry of witness.cases){
    assert.equal(entry.status,'PASS','offline case not passed: '+entry.id)
    for(const key of ['vulnerableObserved','repairedObserved','resetRepeated'])assert.equal(entry[key],true,'offline '+entry.id+' '+key+' not witnessed')
  }
  return {machine,witness}
}
export function verifyDockerArchive(archive,expectedImageId,platform){
  assert.match(expectedImageId,/^sha256:[a-f0-9]{64}$/)
  assert.ok(PLATFORMS.includes(platform))
  const invoke=args=>execFileSync('tar',args,{encoding:'utf8',stdio:['ignore','pipe','pipe'],maxBuffer:2*1024*1024})
  const names=invoke(['-tzf',archive]).trim().split('\n')
  assert.ok(names.length>0&&names.length<10000,'archive entry count invalid')
  const paths=new Map()
  for(const name of names){
    assert.ok(name&&!name.startsWith('/')&&/^[A-Za-z0-9._/-]+$/.test(name)&&!name.split('/').includes('..'),'archive path unsafe')
    const normalized=name.replace(/^\.\//,'').replace(/\/$/,'')
    assert.ok(normalized&&!paths.has(normalized),'duplicate or empty archive entry')
    paths.set(normalized,name)
  }
  const types=invoke(['-tvzf',archive]).trim().split('\n')
  assert.ok(types.every(line=>line.startsWith('-')||line.startsWith('d')),'archive contains links or unsupported entry types')
  assert.ok(paths.has('manifest.json'),'Docker archive manifest missing')
  const manifest=JSON.parse(invoke(['-xOzf',archive,'--',paths.get('manifest.json')]))
  assert.ok(Array.isArray(manifest)&&manifest.length===1,'exactly one intended Docker image required')
  const id=expectedImageId.slice(7),allowedConfigNames=[id+'.json','blobs/sha256/'+id]
  const configName=manifest[0].Config
  assert.ok(allowedConfigNames.includes(configName)&&paths.has(configName),'archive config path differs from expected image')
  const bytes=execFileSync('tar',['-xOzf',archive,'--',paths.get(configName)],{stdio:['ignore','pipe','pipe'],maxBuffer:2*1024*1024})
  assert.equal('sha256:'+sha256(bytes),expectedImageId,'archive config hash differs from expected image')
  const config=JSON.parse(bytes)
  assert.equal(config.os+'/'+config.architecture,platform,'archive config platform differs')
  return {imageId:expectedImageId,platform,manifestEntries:1}
}


export function verifySpdxSubject(sbom,expectedImageId){
  assert.equal(sbom.spdxVersion,'SPDX-2.3')
  assert.ok(Array.isArray(sbom.packages)&&sbom.packages.length>0,'SBOM packages missing')
  const described=new Set([...(sbom.documentDescribes||[]),...(sbom.relationships||[]).filter(r=>r.spdxElementId===(sbom.SPDXID||'SPDXRef-DOCUMENT')&&r.relationshipType==='DESCRIBES').map(r=>r.relatedSpdxElement)])
  const roots=sbom.packages.filter(pkg=>described.has(pkg.SPDXID)&&pkg.primaryPackagePurpose==='CONTAINER')
  assert.equal(roots.length,1,'one described SPDX container subject required')
  const imageIds=(roots[0].annotations||[]).map(annotation=>String(annotation.comment||'').match(/^ImageID: (sha256:[a-f0-9]{64})$/)?.[1]).filter(Boolean)
  if(imageIds.length){
    assert.ok(imageIds.every(id=>id===expectedImageId),'SPDX image annotation differs')
    return
  }
  // Scout local SPDX uses a config-digest OCI PURL. Trivy local SPDX instead
  // uses ImageID annotations above; its OCI PURL, when present, is a registry digest.
  const purls=(roots[0].externalRefs||[]).filter(ref=>ref.referenceType==='purl'&&String(ref.referenceLocator||'').startsWith('pkg:oci/')).map(ref=>ref.referenceLocator)
  assert.ok(purls.some(purl=>decodeURIComponent(purl.match(/@([^?#]+)(?:[?#]|$)/)?.[1]||'')===expectedImageId),'SPDX container identity differs')
}

export async function verifyBundle(directory, expected) {
  const root = fs.realpathSync(directory)
  for (const name of [...requiredFiles, 'CHECKSUMS.sha256']) {
    const file = path.join(root, name)
    assert.ok(fs.lstatSync(file).isFile() && !fs.lstatSync(file).isSymbolicLink(), 'bundle requires regular files')
  }
  const lines = fs.readFileSync(path.join(root, 'CHECKSUMS.sha256'),'utf8').trim().split('\n')
  const checksums = new Map()
  for (const line of lines) {
    const match = line.match(/^([a-f0-9]{64})  ([a-zA-Z0-9.-]+)$/)
    assert.ok(match && requiredFiles.includes(match[2]) && !checksums.has(match[2]), 'unexpected/duplicate checksum entry')
    assert.equal(await fileHash(path.join(root, match[2])), match[1], 'bundle checksum mismatch: ' + match[2])
    checksums.set(match[2], match[1])
  }
  assert.deepEqual([...checksums.keys()].sort(), [...requiredFiles].sort(), 'bundle checksums incomplete')
  const metadata = jsonFile(path.join(root,'metadata.json'))
  assert.equal(metadata.schema, 'ptk-playground-image-candidate/v1')
  assert.equal(metadata.sourceSha, expected.sourceSha)
  assert.equal(metadata.version, expected.version)
  if(expected.origin==='local-frozen'){
    assert.equal(metadata.origin,'local-frozen','local candidate origin required')
    assert.equal(metadata.candidateId,expected.candidateId,'local candidate identity differs')
    assert.equal(metadata.sourceManifestSha256,expected.sourceManifestSha256,'local source manifest differs')
  }else{
    assert.equal(metadata.origin,'github-actions','CI candidate origin required')
    assert.equal(String(metadata.candidateRunId),String(expected.candidateRunId))
    if(expected.candidateRunAttempt!==undefined)assert.equal(String(metadata.candidateRunAttempt),String(expected.candidateRunAttempt),'candidate run attempt differs')
  }
  assert.ok(PLATFORMS.includes(metadata.platform))
  assert.match(metadata.imageId, /^sha256:[a-f0-9]{64}$/)
  if(expected.origin==='local-frozen')assert.equal(typeof metadata.nativePlatform,'boolean','local native evidence state must remain explicit')
  else assert.equal(metadata.nativePlatform,true,'native architecture evidence missing')
  for (const check of ['sourceChecks','content','health','apiSmoke','browserJourney','restart','secrets']) assert.equal(metadata.checks?.[check], true, check + ' not passed')
  assert.equal(metadata.compressedBytes,fs.statSync(path.join(root,'image.tar.gz')).size,'compressed byte receipt differs')
  assert.ok(metadata.compressedBytes<=120000000,'compressed image exceeds120MBbudget')
  assert.ok(Number.isSafeInteger(metadata.unpackedBytes)&&metadata.unpackedBytes>0,'unpacked image byte receipt missing')
  assert.equal(metadata.archiveSha256, checksums.get('image.tar.gz'))
  assert.equal(metadata.sbomSha256, checksums.get('image.spdx.json'))
  assert.equal(metadata.scanSha256, checksums.get('cves.json'))
  assert.ok(Number.isFinite(Date.parse(metadata.scannedAt)), 'scan time missing')
  verifyDockerArchive(path.join(root,'image.tar.gz'),metadata.imageId,metadata.platform)
  const sbom = jsonFile(path.join(root,'image.spdx.json'))
  verifySpdxSubject(sbom,metadata.imageId)
  const scanDocument=jsonFile(path.join(root,'cves.json'))
  if(scanDocument.SchemaVersion===2)assert.equal(scanDocument.Metadata?.ImageID,metadata.imageId,'scan image identity differs')
  assert.ok(!(scanDocument.Results||[]).some(result=>result.Secrets?.length),'private secret findings must not appear in public vulnerability report')
  const entries = vulnerabilityEntries(scanDocument)
  const secrets=verifySecretEvidence(root,metadata)
  return {directory: root, metadata, checksums: Object.fromEntries(checksums), entries, secrets}
}
export function selectedReleasePlatforms(expected,review) {
  if (expected.platforms === undefined) {
    if (review.platforms !== undefined) assert.deepEqual(review.platforms,PLATFORMS,'review platform selection differs from default two-platform scope')
    return [...PLATFORMS]
  }
  assert.equal(expected.origin,'local-frozen','explicit platform selection is local-only')
  assert.deepEqual(expected.platforms,['linux/amd64'],'unsupported explicit release platform selection')
  assert.deepEqual(review.platforms,expected.platforms,'explicit reviewed platform selection missing or different')
  return [...expected.platforms]
}

export async function verifyReview(review, directories, expected, now = Date.now()) {
  const platforms=selectedReleasePlatforms(expected,review)
  assert.ok(SHA.test(expected.sourceSha) && VERSION.test(expected.version), 'release selection invalid')
  if(expected.origin==='local-frozen'){
    assert.match(expected.candidateId || '',/^local-[a-f0-9]{12,64}$/,'local candidate identity invalid')
    assert.match(expected.sourceManifestSha256 || '',HASH,'exact local source manifest required')
    assert.equal(review.origin,'local-frozen')
    assert.equal(review.candidateId,expected.candidateId)
    assert.equal(review.sourceManifestSha256,expected.sourceManifestSha256)
    assert.equal(typeof review.sourceDirty,'boolean','local source dirty state must be explicit')
  }else{
    assert.ok(/^\d+$/.test(String(expected.candidateRunId)),'CI candidate run identity required')
    assert.equal(review.origin,'github-actions','CI review origin required')
  }
  assert.equal(review.schema,'ptk-playground-image-release-review/v1')
  assert.equal(review.approved,true,'owner release review not approved')
  assert.ok(typeof review.reviewer === 'string' && review.reviewer.trim(), 'reviewer missing')
  const reviewedAt = Date.parse(review.reviewedAt), expiresAt = Date.parse(review.expiresAt)
  assert.ok(Number.isFinite(reviewedAt) && reviewedAt <= now && Number.isFinite(expiresAt) && expiresAt >= now && expiresAt > reviewedAt, 'review date/expiry invalid')
  for (const key of (expected.origin==='local-frozen'?['sourceSha','version']:['sourceSha','version','candidateRunId'])) assert.equal(String(review[key]),String(expected[key]),'review selection mismatch: ' + key)
  if(expected.origin==='local-frozen')assert.ok(['ghcr.io/ptklabs/ptk-playground','dpodgurskiy/ptk-playground'].includes(review.registry),'unsupported local publication registry')
  else assert.equal(review.registry,'ghcr.io/ptklabs/ptk-playground')
  let offlineRequired=true
  if(review.offlineValidation!==undefined){
    const policy=review.offlineValidation
    assert.equal(policy?.required,false,'unsupported offline validation policy')
    assert.equal(expected.origin,'local-frozen','owner offline exclusion is local-only')
    assert.deepEqual(expected.platforms,['linux/amd64'],'owner offline exclusion requires explicit AMD64-only scope')
    assert.ok(typeof policy.reason==='string'&&policy.reason.trim().length>=20,'offline exclusion reason missing')
    assert.ok(typeof policy.decisionReference==='string'&&policy.decisionReference.trim(),'offline exclusion owner decision missing')
    offlineRequired=false
  }
  assert.equal(review.allAdvisoriesReviewed,true,'advisory review incomplete')
  assert.ok(Array.isArray(review.images) && review.images.length === platforms.length, platforms.length===2?'two exact reviewed images required':'one exact reviewed AMD64 image required')
  assert.deepEqual(review.images.map(item=>item.platform).sort(), platforms, 'review platforms incomplete/duplicate')
  const bundles = []
  for (const directory of directories) bundles.push(await verifyBundle(directory, expected))
  assert.deepEqual(bundles.map(item=>item.metadata.platform).sort(),platforms,'candidate platforms incomplete/duplicate')
  for (const bundle of bundles) {
    const item = review.images.find(item=>item.platform===bundle.metadata.platform)
    assert.equal(item.imageId,bundle.metadata.imageId,'reviewed image mismatch')
    if(expected.origin==='local-frozen')assert.equal(bundle.metadata.sourceDirty,review.sourceDirty,'local dirty source record differs')
    for (const [key,file] of Object.entries({archiveSha256:'image.tar.gz',sbomSha256:'image.spdx.json',scanSha256:'cves.json',metadataSha256:'metadata.json'})) assert.equal(item[key],bundle.checksums[file],'reviewed receipt mismatch: '+key)
    if(bundle.metadata.unpackedBytes>300000000){
      assert.equal(expected.origin,'local-frozen','canonical CI unpacked image exceeds300MBbudget')
      const exception=item.sizeBudgetException
      assert.equal(exception?.approved,true,'exact local unpacked budget exception not approved')
      assert.equal(exception.imageId,bundle.metadata.imageId,'size exception image differs')
      assert.equal(exception.unpackedBytes,bundle.metadata.unpackedBytes,'size exception bytes differ')
      assert.ok(typeof exception.reason==='string'&&exception.reason.trim().length>=20,'specific size exception reason missing')
    }
    verifyMachineAndOffline(bundle,item,now,{offlineRequired})
    assert.equal(item.secretFixturePolicyApproved,true,'exact fixture secret policy owner review missing')
    assert.equal(item.secretFixturePolicySha256,bundle.metadata.secretFixturePolicySha256,'reviewed fixture policy differs')
    assert.equal(item.secretCheckSha256,bundle.metadata.secretCheckSha256,'reviewed secret receipt differs')
    const highs = bundle.entries.filter(entry=>entry.severity==='HIGH'||entry.severity==='CRITICAL')
    assert.ok(Array.isArray(item.dispositions),'image dispositions missing')
    assert.equal(item.dispositions.length, highs.length,'exact high-advisory and Critical dispositions required')
    for (const high of highs) {
      const decisions = item.dispositions.filter(decision=>decision.id===high.id && decision.purl===high.purl)
      assert.equal(decisions.length,1,'missing/duplicate disposition: '+high.id)
      const decision = decisions[0]
      if(high.severity==='CRITICAL'){
        assert.equal(decision.decision,'not_affected','Critical advisory blocks release except proven component absence')
        assert.equal(decision.justification,'component_not_present','Critical advisory requires component_not_present')
        verifyCriticalComponentEvidence(bundle,item,high)
      }else assert.ok(['not_affected','mitigated','accepted_risk'].includes(decision.decision),'unsupported advisory decision')
      assert.ok(typeof decision.justification==='string' && (high.severity==='CRITICAL'||decision.justification.trim().length >= 20),'specific advisory reasoning missing')
      assert.ok(decision.evidence?.length > 0,'advisory evidence missing')
      assert.ok(decision.evidence.every(entry=>typeof entry.reference==='string' && entry.reference.trim()),'advisory evidence reference missing')
    }
  }
  return bundles
}
async function main() {
  const [command, ...args] = process.argv.slice(2)
  if (command === 'verify') {
    assert.equal(args.length,6,'verify REVIEW AMD64_DIR ARM64_DIR SOURCE_SHA VERSION CANDIDATE_RUN_ID')
    const [reviewFile, amd64, arm64, sourceSha, version, candidateRunId] = args
    const bundles = await verifyReview(jsonFile(reviewFile),[amd64,arm64],{sourceSha,version,candidateRunId})
    console.log(JSON.stringify({approved:true,sourceSha,version,candidateRunId,platforms:bundles.map(bundle=>({platform:bundle.metadata.platform,imageId:bundle.metadata.imageId}))},null,2))
  } else throw new Error('only the offline verify command is supported')
}
if (process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) main().catch(error=>{console.error('Image release gate: '+error.message);process.exitCode=1})
