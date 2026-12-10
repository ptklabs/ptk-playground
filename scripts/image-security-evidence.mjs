#!/usr/bin/env node
// Security evidence is factual input. Only the separate exact-hash owner review authorizes release.
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
const HASH=/^[a-f0-9]{64}$/
const digest=bytes=>crypto.createHash('sha256').update(bytes).digest('hex')
const safeFile=name=>typeof name==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9.-]*\.json$/.test(name)
function receipt(directory,name,hash){
 assert.ok(safeFile(name),'security evidence filename unsafe')
 assert.match(hash||'',HASH,name+' reviewed hash missing')
 const full=path.join(directory,name),stat=fs.lstatSync(full)
 assert.ok(stat.isFile()&&!stat.isSymbolicLink(),name+' must be a regular file')
 assert.ok(stat.size<=1000000,name+' exceeds evidence bound')
 const bytes=fs.readFileSync(full)
 assert.equal(digest(bytes),hash,name+' reviewed hash mismatch')
 return JSON.parse(bytes)
}
function subject(document,metadata){
 assert.equal(document.imageId,metadata.imageId,'security evidence image differs')
 assert.equal(document.platform,metadata.platform,'security evidence platform differs')
}
function inventory(directory,document,metadata,rawHash){
 const result=receipt(directory,document.inventoryFile,document.inventorySha256)
 assert.equal(result.schema,'ptk-playground-selected-image-inventory/v1')
 subject(result,metadata)
 assert.equal(result.archiveSha256,metadata.archiveSha256,'security inventory archive differs')
 assert.equal(result.rawReportSha256,rawHash,'security inventory raw report differs')
 assert.ok(result.fileObservations&&typeof result.fileObservations==='object','effective image file inventory missing')
 assert.ok(typeof result.method==='string'&&result.method.length>=20,'effective image inventory method missing')
 return result
}
const key=entry=>[entry.path,entry.fileSha256,entry.ruleId,entry.startLine,entry.endLine,entry.redactedMatchSha256].join('|')
function validFinding(entry){
 assert.ok(typeof entry.path==='string'&&entry.path.startsWith('/opt/ptk-playground/')&&!entry.path.split('/').some(p=>p==='..'||p==='.')&&/^\/[a-zA-Z0-9_./@-]+$/.test(entry.path),'exact image fixture path required')
 assert.match(entry.fileSha256||'',HASH,'fixture full file hash missing')
 assert.ok(typeof entry.ruleId==='string'&&/^[a-zA-Z0-9._-]+$/.test(entry.ruleId),'exact secret rule required')
 assert.ok(Number.isSafeInteger(entry.startLine)&&entry.startLine>=1&&Number.isSafeInteger(entry.endLine)&&entry.endLine>=entry.startLine,'exact secret line range required')
 assert.match(entry.redactedMatchSha256||'',HASH,'redacted Match representation hash required')
}
export function matchSecretFindings(policy,check,inventoryDocument){
 assert.ok(Array.isArray(policy.entries)&&Array.isArray(check.findings),'fixture policy/findings missing')
 const rules=new Map(),observed=new Map()
 let expected=0,total=0
 for(const entry of policy.entries){
  validFinding(entry)
  assert.ok(Number.isSafeInteger(entry.expectedCount)&&entry.expectedCount>0,'fixture count required')
  assert.ok(typeof entry.fixturePurpose==='string'&&entry.fixturePurpose.trim().length>=20,'specific synthetic fixture purpose required')
  assert.ok(!rules.has(key(entry)),'duplicate fixture policy entry')
  assert.equal(inventoryDocument.fileObservations[entry.path]?.fileSha256,entry.fileSha256,'fixture image file hash differs')
  rules.set(key(entry),entry);expected+=entry.expectedCount
 }
 assert.equal(policy.expectedTotal,expected,'fixture expected count inconsistent')
 for(const entry of check.findings){
  validFinding(entry)
  assert.ok(Number.isSafeInteger(entry.observedCount)&&entry.observedCount>0,'observed fixture count required')
  assert.ok(!observed.has(key(entry)),'duplicate observed secret entry')
  const rule=rules.get(key(entry))
  assert.ok(rule,'unexpected secret finding blocks release')
  assert.equal(entry.observedCount,rule.expectedCount,'fixture secret count drift')
  observed.set(key(entry),entry);total+=entry.observedCount
 }
 assert.equal(observed.size,rules.size,'expected fixture finding missing')
 assert.equal(total,expected,'fixture total drift')
 assert.equal(check.observedTotal,total,'observed secret total inconsistent')
 assert.equal(check.policyMatchedCount,total,'matched secret total inconsistent')
 assert.equal(check.unexpectedCount,0,'unexpected secrets block release')
 assert.equal(check.allMatchRepresentationsRedacted,true,'raw Match representation cannot be retained')
 assert.equal(check.redactionMarkerFindingCount,total,'redacted Match marker count differs')
 return {observedTotal:total,unexpectedCount:0}
}
export function verifySecretEvidence(directory,metadata){
 assert.match(metadata.rawSecretsReportSha256||'',HASH,'private secret report hash required')
 const policy=receipt(directory,'secret-fixture-policy.json',metadata.secretFixturePolicySha256)
 const check=receipt(directory,'secret-check.json',metadata.secretCheckSha256)
 assert.equal(policy.schema,'ptk-playground-secret-fixture-policy/v1')
 assert.equal(check.schema,'ptk-playground-secret-check/v1')
 for(const document of [policy,check]){
  subject(document,metadata)
  assert.equal(document.rawReportSha256,metadata.rawSecretsReportSha256,'private secret report binding differs')
 }
 assert.equal(check.policySha256,metadata.secretFixturePolicySha256,'sanitized receipt fixture policy differs')
 assert.equal(check.inventorySha256,policy.inventorySha256,'sanitized receipt inventory differs')
 const files=inventory(directory,policy,metadata,metadata.rawSecretsReportSha256)
 return matchSecretFindings(policy,check,files)
}
export function verifyCriticalComponentEvidence(bundle,item,entry){
 assert.equal(item.criticalComponentAbsenceApproved,true,'Critical component absence owner review missing')
 return inspectCriticalComponentEvidence(bundle,item.componentAbsenceSha256,entry)
}
export function inspectCriticalComponentEvidence(bundle,proofSha256,entry){
 const {metadata,directory}=bundle
 const proof=receipt(directory,'component-absence.json',proofSha256)
 assert.equal(proof.schema,'ptk-playground-component-absence/v1')
 subject(proof,metadata)
 assert.match(metadata.rawVulnerabilityReportSha256||'',HASH,'private vulnerability report hash required')
 assert.equal(proof.rawReportSha256,metadata.rawVulnerabilityReportSha256,'component proof raw report differs')
 const files=inventory(directory,proof,metadata,metadata.rawVulnerabilityReportSha256)
 assert.ok(Array.isArray(proof.entries),'component entries missing')
 const matches=proof.entries.filter(value=>value.id===entry.id&&value.purl===entry.purl)
 assert.equal(matches.length,1,'exact Critical CVE/package component proof missing')
 const evidence=matches[0]
 assert.equal(evidence.decision,'not_affected','Critical proof must establish not affected')
 assert.equal(evidence.justification,'component_not_present','Critical proof must establish component absence')
 // This reviewed release has one narrowly characterized Debian MiniZip attribution.
 // A new Critical/component requires a separately reviewed verifier change.
 assert.equal(evidence.id,'CVE-2023-45853','unreviewed Critical component proof')
 assert.equal(evidence.component,'MiniZip','unreviewed Critical component')
 assert.equal(evidence.installedPackage?.name,'zlib1g','affected source package identity differs')
 const parsed=entry.purl.match(/^pkg:deb\/debian\/zlib1g@([^?]+)\?(.+)$/)
 assert.ok(parsed,'exact Debian zlib package proof required')
 const version=decodeURIComponent(parsed[1]),params=new URLSearchParams(parsed[2])
 const installedVersion=(params.has('epoch')?params.get('epoch')+':':'')+version
 assert.equal(evidence.installedPackage.version,installedVersion,'component package version differs')
 assert.equal(params.get('arch'),metadata.platform.split('/')[1],'component package architecture differs')
 assert.equal(evidence.checks?.effectiveArchiveInspection,true,'effective archive component inspection missing')
 assert.deepEqual(evidence.checks.affectedComponentPaths,[],'affected component paths present')
 assert.equal(evidence.checks.affectedSeparatePackagesInstalled,false,'affected separate component installed')
 assert.deepEqual(files.componentPathMatches?.MiniZip,[],'inventory contains affected component')
 assert.ok(Array.isArray(files.relatedInstalledPackages),'installed package inventory missing')
 assert.ok(files.relatedInstalledPackages.some(value=>(value.name||value.Package)===evidence.installedPackage.name&&(value.version||value.Version)===installedVersion),'installed package inventory identity differs')
 assert.ok(!files.relatedInstalledPackages.some(value=>/^(?:minizip|libminizip)/.test(value.name||value.Package||'')),'MiniZip package present')
 const lists=Object.entries(evidence.checks.zlibPackageListFiles||{})
 assert.ok(lists.length>0,'zlib installed file list missing')
 for(const [name,observation]of lists){
  const actual=files.packageLists?.[name]
  assert.ok(actual,'zlib package list inventory missing')
  assert.match(observation.fileSha256||'',HASH)
  assert.equal(actual.fileSha256,observation.fileSha256,'zlib package list hash differs')
  assert.equal(observation.miniZipReferences,false,'MiniZip package file reference present')
  assert.equal(actual.miniZipReferences,false,'MiniZip package inventory reference present')
 }
 assert.ok(Array.isArray(evidence.distributionEvidence)&&evidence.distributionEvidence.some(value=>value.url==='https://security-tracker.debian.org/tracker/CVE-2023-45853'&&typeof value.claim==='string'&&value.claim.length>=20),'Debian primary component attribution evidence missing')
 return proof
}
