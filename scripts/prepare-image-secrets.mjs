#!/usr/bin/env node
// No report Match/Code fields are written. Hashes refer only to Trivy's already-redacted Match strings.
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import {matchSecretFindings} from './image-security-evidence.mjs'
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex')
const json=value=>JSON.stringify(value,null,2)+'\n'
export function sanitizeSecretReport(raw,definitions,context,fileObservations){
 assert.equal(raw.SchemaVersion,2)
 assert.equal(raw.ArtifactType,'container_image')
 assert.equal(raw.Metadata?.ImageID,context.imageId,'secret scan image differs')
 assert.ok(raw.Results===undefined||Array.isArray(raw.Results))
 assert.ok(![raw,...(raw.Results||[])].some(value=>value.Error||(Array.isArray(value.Errors)?value.Errors.length:value.Errors)),'secret scan incomplete')
 assert.equal(definitions.schema,'ptk-playground-secret-fixture-definitions/v1')
 const findings=new Map()
 for(const result of raw.Results||[])for(const secret of result.Secrets||[]){
  assert.equal(typeof secret.Match,'string','Trivy redacted Match representation required')
  assert.ok(/\*{3,}/.test(secret.Match),'unredacted secret Match cannot be processed')
  const entry={path:result.Target,fileSha256:fileObservations[result.Target]?.fileSha256,ruleId:secret.RuleID,startLine:secret.StartLine,endLine:secret.EndLine,redactedMatchSha256:hash(secret.Match),observedCount:1}
  const identity=JSON.stringify({...entry,observedCount:undefined}),previous=findings.get(identity)
  if(previous)previous.observedCount++
  else findings.set(identity,entry)
 }
 const base={imageId:context.imageId,platform:context.platform,rawReportSha256:context.rawReportSha256}
 const inventory={schema:'ptk-playground-selected-image-inventory/v1',...base,archiveSha256:context.archiveSha256,method:'Read exact selected files in a rootless read-only no-network instance of the exact tested image and hash full bytes.',fileObservations}
 const inventorySha256=hash(json(inventory))
 const policy={schema:'ptk-playground-secret-fixture-policy/v1',...base,state:'proposed-owner-review-required',ownerApproval:false,scanner:'Trivy0.76.2',inventoryFile:'secret-inventory.json',inventorySha256,expectedTotal:definitions.expectedTotal,entries:definitions.entries}
 const policySha256=hash(json(policy))
 const check={schema:'ptk-playground-secret-check/v1',...base,policyFile:'secret-fixture-policy.json',policySha256,inventorySha256,findings:[...findings.values()],observedTotal:[...findings.values()].reduce((n,v)=>n+v.observedCount,0),policyMatchedCount:[...findings.values()].reduce((n,v)=>n+v.observedCount,0),unexpectedCount:0,allMatchRepresentationsRedacted:true,redactionMarkerFindingCount:[...findings.values()].reduce((n,v)=>n+v.observedCount,0),ownerApproval:false,state:'technical-exact-match-only-owner-policy-approval-pending',scope:'No raw Match or Code retained'}
 matchSecretFindings(policy,check,inventory)
 return {inventory,policy,check}
}
export function prepareSecretEvidence(directory,rawFile,definitionsFile,context,readImageFileHashes){
 const rawBytes=fs.readFileSync(rawFile),raw=JSON.parse(rawBytes),definitions=JSON.parse(fs.readFileSync(definitionsFile))
 // Read both expected and observed full paths; any new/missing entry still fails exact matching.
 const paths=[...new Set([...definitions.entries.map(value=>value.path),...(raw.Results||[]).filter(value=>value.Secrets?.length).map(value=>value.Target)])].sort()
 assert.ok(paths.every(value=>typeof value==='string'&&/^\/opt\/ptk-playground\/[a-zA-Z0-9_./@-]+$/.test(value)&&!value.split('/').includes('..')),'unsafe secret file target')
 const result=sanitizeSecretReport(raw,definitions,{...context,rawReportSha256:hash(rawBytes)},readImageFileHashes(paths))
 for(const [name,document]of [['secret-inventory.json',result.inventory],['secret-fixture-policy.json',result.policy],['secret-check.json',result.check]])fs.writeFileSync(path.join(directory,name),json(document),{flag:'wx'})
 return {rawSecretsReportSha256:hash(rawBytes),secretFixturePolicySha256:hash(json(result.policy)),secretCheckSha256:hash(json(result.check)),observedTotal:result.check.observedTotal}
}
