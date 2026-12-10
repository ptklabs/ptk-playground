import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {execFileSync} from 'node:child_process'
import {gzipSync} from 'node:zlib'
import {fileURLToPath} from 'node:url'
import {fileHash, verifyReview, verifyBundle, vulnerabilityEntries, VERSION, jsonRecord, checksumDocument, sha256, verifyDockerArchive, verifySpdxSubject} from '../scripts/image-release.mjs'
import {sanitizeSecretReport} from '../scripts/prepare-image-secrets.mjs'
import {verifySecretEvidence,matchSecretFindings} from '../scripts/image-security-evidence.mjs'
const expected={sourceSha:'a'.repeat(40),version:'1.1.0',candidateRunId:'123',candidateRunAttempt:'1'}
const now=Date.parse('2026-11-06T12:00:00Z')
const json=value=>JSON.stringify(value,null,2)+'\n'

function tarBytes(entries){
 const blocks=[]
 for(const entry of entries){
  const bytes=Buffer.isBuffer(entry.bytes)?entry.bytes:Buffer.from(entry.bytes||'')
  const header=Buffer.alloc(512)
  header.write(entry.name,0,100)
  header.write('0000644\0',100,8);header.write('0000000\0',108,8);header.write('0000000\0',116,8)
  header.write(bytes.length.toString(8).padStart(11,'0')+'\0',124,12)
  header.write('00000000000\0',136,12);header.fill(32,148,156)
  header.write(entry.type||'0',156,1);header.write('ustar\0',257,6);header.write('00',263,2)
  const sum=header.reduce((n,value)=>n+value,0)
  header.write(sum.toString(8).padStart(6,'0')+'\0 ',148,8)
  blocks.push(header,bytes,Buffer.alloc((512-bytes.length%512)%512))
 }
 return gzipSync(Buffer.concat([...blocks,Buffer.alloc(1024)]))
}
function dockerArchive(arch,extra=[],manifestEntries=1){
 const config=Buffer.from(JSON.stringify({os:'linux',architecture:arch,config:{User:'node',Cmd:['node','passive/server.mjs']},rootfs:{type:'layers',diff_ids:[]}}))
 const digest=sha256(config),configFile='blobs/sha256/'+digest
 const manifest=Array.from({length:manifestEntries},()=>({Config:configFile,RepoTags:['ptk-playground:unit-'+arch],Layers:[]}))
 return {imageId:'sha256:'+digest,bytes:tarBytes([{name:'manifest.json',bytes:JSON.stringify(manifest)},{name:configFile,bytes:config},...extra])}
}
async function rehashBundle(directory){
 const names=['image.tar.gz','image.spdx.json','cves.json','metadata.json'],lines=[]
 for(const name of names)lines.push((await fileHash(path.join(directory,name)))+'  '+name)
 fs.writeFileSync(path.join(directory,'CHECKSUMS.sha256'),lines.join('\n')+'\n')
}
async function changeReceipt(f,index,name,change){
 const file=path.join(f.directories[index],name),receipt=JSON.parse(fs.readFileSync(file));change(receipt);fs.writeFileSync(file,json(receipt))
 f.review.images[index][name==='machine-check.json'?'machineCheckSha256':'offlineRehearsalSha256']=await fileHash(file)
}


async function addSecrets(directory,metadata,withFinding=false){
 const fakeMatch='fixture=*****',imagePath='/opt/ptk-playground/passive/synthetic-fixture.js',fileSha256=sha256('synthetic fixture full bytes')
 const definition={path:imagePath,fileSha256,ruleId:'synthetic-fixture',startLine:7,endLine:7,redactedMatchSha256:sha256(fakeMatch),expectedCount:1,fixturePurpose:'Deliberately synthetic training fixture; no live account or credential.'}
 const raw={SchemaVersion:2,ArtifactType:'container_image',Metadata:{ImageID:metadata.imageId},Results:withFinding?[{Target:imagePath,Class:'secret',Secrets:[{RuleID:definition.ruleId,StartLine:7,EndLine:7,Match:fakeMatch,Code:{Lines:[{Content:'PRIVATE_RAW_CODE_SENTINEL'}]}}]}]:[]}
 const rawReportSha256=sha256(json(raw)),definitions={schema:'ptk-playground-secret-fixture-definitions/v1',expectedTotal:withFinding?1:0,entries:withFinding?[definition]:[]}
 const result=sanitizeSecretReport(raw,definitions,{imageId:metadata.imageId,platform:metadata.platform,archiveSha256:metadata.archiveSha256,rawReportSha256},withFinding?{[imagePath]:{fileSha256,bytes:27}}:{})
 for(const [file,document]of [['secret-inventory.json',result.inventory],['secret-fixture-policy.json',result.policy],['secret-check.json',result.check]])fs.writeFileSync(path.join(directory,file),json(document))
 Object.assign(metadata,{rawSecretsReportSha256:rawReportSha256,secretFixturePolicySha256:sha256(json(result.policy)),secretCheckSha256:sha256(json(result.check))})
 return result
}
async function refreshReviewedBundle(f,index=0){
 const directory=f.directories[index]
 await rehashBundle(directory)
 const metadata=JSON.parse(fs.readFileSync(path.join(directory,'metadata.json')))
 Object.assign(f.review.images[index],{metadataSha256:await fileHash(path.join(directory,'metadata.json')),scanSha256:metadata.scanSha256,secretFixturePolicySha256:metadata.secretFixturePolicySha256,secretCheckSha256:metadata.secretCheckSha256})
}
async function addCritical(f,index=0){
 const directory=f.directories[index],metadata=JSON.parse(fs.readFileSync(path.join(directory,'metadata.json'))),arch=metadata.platform.split('/')[1],file=path.join(directory,'cves.json'),scan=JSON.parse(fs.readFileSync(file)),purl='pkg:deb/debian/zlib1g@1.2.13.dfsg-1?arch='+arch+'&distro=debian-12.15&epoch=1'
 scan.Results[0].Vulnerabilities=[{VulnerabilityID:'CVE-2023-45853',Severity:'CRITICAL',PkgIdentifier:{PURL:purl}}]
 fs.writeFileSync(file,json(scan));metadata.scanSha256=metadata.rawVulnerabilityReportSha256=await fileHash(file)
 fs.writeFileSync(path.join(directory,'metadata.json'),json(metadata));await refreshReviewedBundle(f,index)
 const list='var/lib/dpkg/info/zlib1g:'+arch+'.list',observation={fileSha256:sha256('exact dpkg package list'),bytes:261,miniZipReferences:false}
 const inventory={schema:'ptk-playground-selected-image-inventory/v1',imageId:metadata.imageId,platform:metadata.platform,archiveSha256:metadata.archiveSha256,rawReportSha256:metadata.rawVulnerabilityReportSha256,method:'Read Docker-save effective layers and exact dpkg installed package and file inventories.',fileObservations:{},componentPathMatches:{MiniZip:[]},relatedInstalledPackages:[{name:'zlib1g',version:'1:1.2.13.dfsg-1',source:'zlib'}],packageLists:{[list]:observation}}
 fs.writeFileSync(path.join(directory,'component-inventory.json'),json(inventory))
 const proof={schema:'ptk-playground-component-absence/v1',imageId:metadata.imageId,platform:metadata.platform,ownerApproval:false,state:'proposed-owner-review-required',rawReportSha256:metadata.rawVulnerabilityReportSha256,inventoryFile:'component-inventory.json',inventorySha256:sha256(json(inventory)),entries:[{id:'CVE-2023-45853',purl,decision:'not_affected',justification:'component_not_present',component:'MiniZip',installedPackage:{name:'zlib1g',version:'1:1.2.13.dfsg-1',source:'zlib'},checks:{effectiveArchiveInspection:true,affectedComponentPaths:[],affectedSeparatePackagesInstalled:false,zlibPackageListFiles:{[list]:observation}},distributionEvidence:[{url:'https://security-tracker.debian.org/tracker/CVE-2023-45853',claim:'Debian states that contrib MiniZip is not built or supplied by the affected core zlib package.'}]}]}
 fs.writeFileSync(path.join(directory,'component-absence.json'),json(proof))
 Object.assign(f.review.images[index],{criticalComponentAbsenceApproved:true,componentAbsenceSha256:sha256(json(proof)),dispositions:[{id:'CVE-2023-45853',purl,decision:'not_affected',justification:'component_not_present',evidence:[{reference:'component-absence.json'}]}]})
 return {proof,inventory,metadata}
}

async function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'playground-release-gate-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
 const directories=[],images=[]
 for(const [n,arch] of ['amd64','arm64'].entries()){
  const directory=path.join(root,arch);fs.mkdirSync(directory);directories.push(directory)
  const archive=dockerArchive(arch),imageId=archive.imageId
  const purl='pkg:deb/debian/example@1?arch='+arch
  const scan={SchemaVersion:2,ArtifactType:'container_image',Metadata:{ImageID:imageId,OS:{Family:'debian',Name:'12.12'}},Results:[{Target:'debian',Class:'os-pkgs',Type:'debian',Vulnerabilities:[{VulnerabilityID:'CVE-2026-12345',Severity:'HIGH',PkgIdentifier:{PURL:purl}}]}]}
  fs.writeFileSync(path.join(directory,'image.tar.gz'),archive.bytes)
  fs.writeFileSync(path.join(directory,'image.spdx.json'),json({spdxVersion:'SPDX-2.3',SPDXID:'SPDXRef-DOCUMENT',relationships:[{spdxElementId:'SPDXRef-DOCUMENT',relationshipType:'DESCRIBES',relatedSpdxElement:'SPDXRef-Image'}],packages:[{SPDXID:'SPDXRef-Image',primaryPackagePurpose:'CONTAINER',annotations:[{comment:'ImageID: '+imageId}]}]}))
  fs.writeFileSync(path.join(directory,'cves.json'),json(scan))
  const metadata={schema:'ptk-playground-image-candidate/v1',origin:'github-actions',...expected,platform:'linux/'+arch,nativePlatform:true,imageId,compressedBytes:archive.bytes.length,unpackedBytes:1000000,checks:Object.fromEntries(['sourceChecks','content','health','apiSmoke','browserJourney','restart','secrets'].map(check=>[check,true])),scannedAt:'2026-11-06T10:00:00Z',archiveSha256:await fileHash(path.join(directory,'image.tar.gz')),sbomSha256:await fileHash(path.join(directory,'image.spdx.json')),scanSha256:await fileHash(path.join(directory,'cves.json'))}
  await addSecrets(directory,metadata)
  fs.writeFileSync(path.join(directory,'metadata.json'),json(metadata))
  const hashes={}
  for(const name of ['image.tar.gz','image.spdx.json','cves.json','metadata.json'])hashes[name]=await fileHash(path.join(directory,name))
  fs.writeFileSync(path.join(directory,'CHECKSUMS.sha256'),Object.entries(hashes).map(([file,sha])=>sha+'  '+file).join('\n')+'\n')

  const machine={schema:'ptk-playground-machine-check/v1',status:'PASS',phase:'complete',startedAt:'2026-11-06T10:00:00Z',finishedAt:'2026-11-06T10:01:00Z',imageId,expectedImageId:imageId,platform:'linux/'+arch,hostArchitecture:arch,engineOs:'linux',engineArchitecture:arch,runtimeArchitecture:arch,nativePlatformConsistency:'PASS',strictBothPortHealth:'PASS',isolation:'PASS',cleanup:'PASS',coldHealthySeconds:10,restartHealthySeconds:10,waitBudgetSecondsPerStart:90,sourceCheckoutRequired:false,pullAttempted:false,loadAttempted:false,buildAttempted:false,dependencyInstallAttempted:false}
  fs.writeFileSync(path.join(directory,'machine-check.json'),json(machine))
  const machineCheckSha256=await fileHash(path.join(directory,'machine-check.json'))
  const witness={schema:'ptk-playground-offline-rehearsal/v1',status:'PASS',witnessType:'human',witnessedBy:'Unit fixture reviewer',witnessedAt:'2026-11-06T11:00:00Z',imageId,platform:'linux/'+arch,machineReceiptSha256:machineCheckSha256,internetPhysicallyDisconnected:true,sourceCheckoutAbsent:true,dependencyInstallAttempted:false,imageBuildAttempted:false,registryLoginRequired:false,cleanup:'PASS',cases:['saved-workspace','support-widget','stored-xss','on-demand-analytics'].map(id=>({id,status:'PASS',vulnerableObserved:true,repairedObserved:true,resetRepeated:true}))}
  fs.writeFileSync(path.join(directory,'offline-rehearsal.json'),json(witness))
  const offlineRehearsalSha256=await fileHash(path.join(directory,'offline-rehearsal.json'))
  images.push({secretFixturePolicyApproved:true,secretFixturePolicySha256:metadata.secretFixturePolicySha256,secretCheckSha256:metadata.secretCheckSha256,machineCheckSha256,offlineRehearsalSha256,platform:'linux/'+arch,imageId,archiveSha256:hashes['image.tar.gz'],sbomSha256:hashes['image.spdx.json'],scanSha256:hashes['cves.json'],metadataSha256:hashes['metadata.json'],offlineFreshMachineRehearsal:{passed:true,nativePlatform:'linux/'+arch,evidence:[{reference:'https://github.com/ptklabs/ptk-playground/actions/runs/123',sha256:'b'.repeat(64)}]},dispositions:[{id:'CVE-2026-12345',purl,decision:'mitigated',justification:'Specific prerequisite removed in the exact reviewed image.',evidence:[{reference:'https://github.com/ptklabs/ptk-playground/actions/runs/123'}]}]})
 }
 const review={schema:'ptk-playground-image-release-review/v1',origin:'github-actions',approved:true,reviewer:'Fixture owner',reviewedAt:'2026-11-06T11:00:00Z',expiresAt:'2026-11-09T18:00:00Z',...expected,registry:'ghcr.io/ptklabs/ptk-playground',allAdvisoriesReviewed:true,images}
 return {root,directories,review}
}
async function rewrite(directory,change){
 const file=path.join(directory,'metadata.json'),metadata=JSON.parse(fs.readFileSync(file));change(metadata);fs.writeFileSync(file,json(metadata))
 const lines=fs.readFileSync(path.join(directory,'CHECKSUMS.sha256'),'utf8').trim().split('\n').filter(line=>!line.endsWith('  metadata.json'))
 lines.push((await fileHash(file))+'  metadata.json');fs.writeFileSync(path.join(directory,'CHECKSUMS.sha256'),lines.join('\n')+'\n')
}
test('two exact native tested platform bundles with per-image review pass',async t=>{const f=await fixture(t);assert.equal((await verifyReview(f.review,f.directories,expected,now)).length,2)})
test('a pending owner review cannot be converted into publication by passing runtime checks',async t=>{const f=await fixture(t);f.review.approved=false;await assert.rejects(verifyReview(f.review,f.directories,expected,now),/not approved/)})
test('an expired or future-dated review blocks publication',async t=>{const f=await fixture(t);f.review.expiresAt='2026-11-06T11:59:59Z';await assert.rejects(verifyReview(f.review,f.directories,expected,now),/expiry/);f.review.expiresAt='2026-11-09T18:00:00Z';f.review.reviewedAt='2026-11-06T12:00:01Z';await assert.rejects(verifyReview(f.review,f.directories,expected,now),/expiry/)})
test('a different source/version/candidate run cannot reuse a reviewed image',async t=>{const f=await fixture(t);for(const [key,value]of [['sourceSha','c'.repeat(40)],['version','1.1.1'],['candidateRunId','456']]){const review=structuredClone(f.review);review[key]=value;await assert.rejects(verifyReview(review,f.directories,expected,now),/selection mismatch/)}})
test('archive corruption fails before a registry operation is possible',async t=>{const f=await fixture(t);fs.appendFileSync(path.join(f.directories[0],'image.tar.gz'),'changed');await assert.rejects(verifyReview(f.review,f.directories,expected,now),/checksum mismatch/)})
test('a rehashed metadata record cannot claim an image ID different from its archive',async t=>{const f=await fixture(t);await rewrite(f.directories[0],m=>{m.imageId='sha256:'+'c'.repeat(64)});await assert.rejects(verifyReview(f.review,f.directories,expected,now),/archive config path differs from expected image/)})
test('a different native run attempt cannot mix with a prior platform artifact',async t=>{const f=await fixture(t);await rewrite(f.directories[0],m=>{m.candidateRunAttempt='2'});await assert.rejects(verifyReview(f.review,f.directories,expected,now),/attempt differs/)})
test('emulated-only or missing native architecture evidence blocks publication',async t=>{const f=await fixture(t);await rewrite(f.directories[0],m=>{m.nativePlatform=false});await assert.rejects(verifyReview(f.review,f.directories,expected,now),/native architecture/)})
test('a failed secret or browser check cannot be hidden by a passing healthcheck',async t=>{for(const check of ['secrets','browserJourney']){const f=await fixture(t);await rewrite(f.directories[0],m=>{m.checks[check]=false});await assert.rejects(verifyReview(f.review,f.directories,expected,now),new RegExp(check+' not passed'))}})
test('the raw scan is bound to the exact tested image identity',async t=>{const f=await fixture(t);const file=path.join(f.directories[0],'cves.json'),scan=JSON.parse(fs.readFileSync(file));scan.Metadata.ImageID='sha256:'+'d'.repeat(64);fs.writeFileSync(file,json(scan));const scanSha=await fileHash(file);await rewrite(f.directories[0],m=>{m.scanSha256=scanSha});const names=['image.tar.gz','image.spdx.json','cves.json','metadata.json'],lines=[];for(const name of names)lines.push((await fileHash(path.join(f.directories[0],name)))+'  '+name);fs.writeFileSync(path.join(f.directories[0],'CHECKSUMS.sha256'),lines.join('\n')+'\n');await assert.rejects(verifyBundle(f.directories[0],expected),/scan image identity differs/)})
test('all high findings need exact CVE and package dispositions; a blanket teaching exception fails',async t=>{const f=await fixture(t);f.review.images[0].dispositions[0].purl='pkg:deb/debian/other@1';await assert.rejects(verifyReview(f.review,f.directories,expected,now),/disposition/);f.review.images[0].dispositions[0].purl='pkg:deb/debian/example@1?arch=amd64';f.review.images[0].dispositions[0].decision='teaching_fixture';await assert.rejects(verifyReview(f.review,f.directories,expected,now),/unsupported advisory decision/)})
test('removing or duplicating an advisory decision fails',async t=>{const f=await fixture(t);f.review.images[0].dispositions=[];await assert.rejects(verifyReview(f.review,f.directories,expected,now),/exact high-advisory/);f.review.images[0].dispositions=[f.review.images[1].dispositions[0],f.review.images[1].dispositions[0]];await assert.rejects(verifyReview(f.review,f.directories,expected,now),/exact high-advisory/)})
test('fresh offline-machine rehearsal evidence remains separate from CI runtime checks',async t=>{const f=await fixture(t);await changeReceipt(f,0,'offline-rehearsal.json',r=>{r.status='FAIL'});await assert.rejects(verifyReview(f.review,f.directories,expected,now),/offline rehearsal not passed/)})
test('both platforms are required and duplicate platform records are rejected',async t=>{const f=await fixture(t);f.review.images[1].platform='linux/amd64';await assert.rejects(verifyReview(f.review,f.directories,expected,now),/platforms incomplete/)})
test('symlinked bundle contents cannot redirect the reviewed inputs',async t=>{const f=await fixture(t),file=path.join(f.directories[0],'image.tar.gz');fs.renameSync(file,path.join(f.root,'outside'));fs.symlinkSync(path.join(f.root,'outside'),file);await assert.rejects(verifyBundle(f.directories[0],expected),/regular files/)})
test('scan results preserve exact CVE/package identities and reject unknown formats',()=>{assert.deepEqual(vulnerabilityEntries({SchemaVersion:2,ArtifactType:'container_image',Metadata:{OS:{Family:'debian',Name:'12.12'}},Results:[{Class:'os-pkgs',Type:'debian',Vulnerabilities:[{VulnerabilityID:'CVE-2026-1',Severity:'HIGH',PkgIdentifier:{PURL:'pkg:deb/debian/x@1'}}]}]}),[{id:'CVE-2026-1',purl:'pkg:deb/debian/x@1',severity:'HIGH'}]);assert.throws(()=>vulnerabilityEntries({}),/schema2 required/)})
test('legacy Scout SARIF remains inspectable without importing blanket suppressions',()=>{const report={version:'2.1.0',runs:[{tool:{driver:{name:'Docker Scout',rules:[{id:'CVE-2026-1',properties:{cvssV3_severity:'HIGH',purls:['pkg:deb/debian/x@1']}}]}},results:[{ruleId:'CVE-2026-1',ruleIndex:0}]}]};assert.equal(vulnerabilityEntries(report)[0].purl,'pkg:deb/debian/x@1');report.runs[0].tool.driver.rules[0].properties.cvssV3_severity='';assert.throws(()=>vulnerabilityEntries(report),/unknown severity/)})

test('a Critical advisory blocks release even when an owner attempts a risk acceptance',async t=>{const f=await fixture(t);await addCritical(f);f.review.images[0].dispositions[0].decision='accepted_risk';await assert.rejects(verifyReview(f.review,f.directories,expected,now),/Critical advisory blocks release/)})

test('local frozen archives require explicit source-manifest and dirty-state review',async t=>{
 const f=await fixture(t),selection={origin:'local-frozen',sourceSha:expected.sourceSha,version:expected.version,candidateId:'local-f13f545a4a46',sourceManifestSha256:'f'.repeat(64)}
 const review=f.review;review.origin='local-frozen';review.candidateId=selection.candidateId;review.sourceManifestSha256=selection.sourceManifestSha256;review.sourceDirty=true;delete review.candidateRunId
 for(let n=0;n<f.directories.length;n++){
  await rewrite(f.directories[n],m=>{m.origin='local-frozen';m.candidateId=selection.candidateId;m.sourceManifestSha256=selection.sourceManifestSha256;m.sourceDirty=true;if(n===1)m.nativePlatform=false;delete m.candidateRunId;delete m.candidateRunAttempt})
  review.images[n].metadataSha256=await fileHash(path.join(f.directories[n],'metadata.json'))
 }
 assert.equal((await verifyReview(review,f.directories,selection,now)).length,2)
 review.sourceManifestSha256='e'.repeat(64)
 await assert.rejects(verifyReview(review,f.directories,selection,now))
})
test('local frozen archives cannot be presented as signed CI-run evidence',async t=>{
 const f=await fixture(t);await rewrite(f.directories[0],m=>{m.origin='local-frozen';m.candidateId='local-f13f545a4a46'})
 await assert.rejects(verifyReview(f.review,f.directories,expected,now),/CI candidate origin required/)
})

test('the actual shared version and metadata formatters accept1.1.0 and emit real newline bytes',()=>{
 assert.ok(VERSION.test('1.1.0'));assert.ok(VERSION.test('1.1.0-rc.1'));assert.ok(!VERSION.test('1.1.0; echo unsafe'))
 const value={title:'line1\nline2'},serialized=jsonRecord(value)
 assert.equal(serialized.charCodeAt(serialized.length-1),10)
 assert.deepEqual(JSON.parse(serialized),value)
 const checksums=checksumDocument([{file:'image.tar.gz',sha256:'a'.repeat(64)},{file:'metadata.json',sha256:'b'.repeat(64)}])
 assert.equal(checksums,'a'.repeat(64)+'  image.tar.gz\n'+'b'.repeat(64)+'  metadata.json\n')
 assert.equal(checksums.split('\n').filter(Boolean).length,2)
})
test('generated workflow input-validation code really executes for1.1.0 and rejects injected input',t=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'playground-workflow-input-'));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}))
 fs.writeFileSync(path.join(directory,'package.json'),JSON.stringify({name:'@ptklabs/ptk-playground',version:'1.1.0'}))
 const workflow=fs.readFileSync(new URL('../.github/workflows/release-image.yml',import.meta.url),'utf8')
 const line=workflow.split('\n').map(line=>line.trim()).find(line=>line.startsWith('node --input-type=module -e ')&&line.includes('DEPENDENCY_APPROVAL'))
 assert.ok(line?.startsWith("node --input-type=module -e '")&&line.endsWith("'"))
 const body=line.slice("node --input-type=module -e '".length,-1)
 const env={...process.env,DEPENDENCY_APPROVAL:'CI_DOWNLOADS_REVIEWED',RELEASE_SOURCE_SHA:'a'.repeat(40),GITHUB_SHA:'a'.repeat(40),RELEASE_VERSION:'1.1.0',ARCH:process.arch==='arm64'?'arm64':'amd64'}
 execFileSync(process.execPath,['--input-type=module','-e',body],{cwd:directory,env,stdio:'pipe'})
 assert.throws(()=>execFileSync(process.execPath,['--input-type=module','-e',body],{cwd:directory,env:{...env,RELEASE_VERSION:'1.1.0; echo unsafe'},stdio:'pipe'}))
})

function trivyReport(vulnerabilities=[],results=undefined){
 return {SchemaVersion:2,ArtifactType:'container_image',Metadata:{ImageID:'sha256:'+'1'.repeat(64),OS:{Family:'debian',Name:'12.12'}},Results:results||[{Target:'image (debian12.12)',Class:'os-pkgs',Type:'debian',Vulnerabilities:vulnerabilities}]}
}
const duplicateVulnerability=severity=>({VulnerabilityID:'CVE-2026-99999',Severity:severity,PkgIdentifier:{PURL:'pkg:deb/debian/repeated@1'}})
test('Trivy duplicate CVE/package records preserve worst severity regardless of order',()=>{
 for(const pair of [['CRITICAL','LOW'],['LOW','CRITICAL'],['HIGH','LOW'],['LOW','HIGH'],['HIGH','UNKNOWN']]){
  const entries=vulnerabilityEntries(trivyReport(pair.map(duplicateVulnerability)))
  assert.equal(entries.length,1)
  assert.equal(entries[0].severity,pair.includes('CRITICAL')?'CRITICAL':'HIGH')
 }
})
test('Scout duplicate CVE/package rules cannot downgrade Critical or High',()=>{
 for(const pair of [['CRITICAL','LOW'],['LOW','CRITICAL'],['HIGH','LOW'],['HIGH','UNSPECIFIED']]){
  const rules=pair.map(severity=>({id:'CVE-2026-99999',properties:{cvssV3_severity:severity,purls:['pkg:deb/debian/repeated@1']}}))
  const report={version:'2.1.0',runs:[{tool:{driver:{name:'Docker Scout',rules}},results:rules.map((r,i)=>({ruleId:r.id,ruleIndex:i}))}]}
  assert.equal(vulnerabilityEntries(report)[0].severity,pair.includes('CRITICAL')?'CRITICAL':'HIGH')
 }
})
test('a secret-only or language-only Trivy report cannot prove Debian image vulnerability coverage',()=>{
 for(const result of [
  {Target:'app.js',Class:'secret',Type:'secret',Secrets:[]},
  {Target:'package-lock.json',Class:'lang-pkgs',Type:'npm',Vulnerabilities:[]}
 ])assert.throws(()=>vulnerabilityEntries(trivyReport([], [result])),/OS vulnerability result missing/)
})
test('a real zero-finding Debian OS vulnerability result remains valid',()=>{
 const report=trivyReport()
 delete report.Results[0].Vulnerabilities
 assert.deepEqual(vulnerabilityEntries(report),[])
})
test('an OS result from a different distribution/version cannot qualify the Bookworm image',()=>{
 for(const os of [{Family:'alpine',Name:'3.22'},{Family:'debian',Name:'13'}]){
  const report=trivyReport();report.Metadata.OS=os
  assert.throws(()=>vulnerabilityEntries(report),/OS vulnerability coverage missing/)
 }
})

test('a valid Docker archive config is bound before any daemon load',async t=>{
 const f=await fixture(t),bundle=await verifyBundle(f.directories[0],expected)
 assert.equal(verifyDockerArchive(path.join(f.directories[0],'image.tar.gz'),bundle.metadata.imageId,'linux/amd64').manifestEntries,1)
})
test('a correctly rehashed archive of another image cannot use an already-known claimed image ID',async t=>{
 const f=await fixture(t),directory=f.directories[0],wrong=dockerArchive('arm64')
 fs.writeFileSync(path.join(directory,'image.tar.gz'),wrong.bytes)
 const digest=await fileHash(path.join(directory,'image.tar.gz'));await rewrite(directory,m=>{m.archiveSha256=digest;m.compressedBytes=wrong.bytes.length});await rehashBundle(directory)
 await assert.rejects(verifyBundle(directory,expected),/archive config path differs from expected image/)
})
test('Docker archives reject traversal paths, links and multiple intended images',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'archive-shape-test-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
 for(const [name,archive,error]of [
  ['traversal',dockerArchive('amd64',[{name:'../escape',bytes:'x'}]),/archive path unsafe/],
  ['link',dockerArchive('amd64',[{name:'link',type:'2'}]),/links or unsupported/],
  ['multiple',dockerArchive('amd64',[],2),/one intended Docker image/]
 ]){
  const file=path.join(root,name+'.tar.gz');fs.writeFileSync(file,archive.bytes)
  assert.throws(()=>verifyDockerArchive(file,archive.imageId,'linux/amd64'),error)
 }
})
test('native machine receipt content is rehashed and must identify this exact image',async t=>{
 const f=await fixture(t);await changeReceipt(f,0,'machine-check.json',r=>{r.imageId='sha256:'+'d'.repeat(64)})
 await assert.rejects(verifyReview(f.review,f.directories,expected,now),/machine receipt image differs/)
})
test('native receipts from a different architecture cannot qualify local emulated checks',async t=>{
 const f=await fixture(t);await changeReceipt(f,0,'machine-check.json',r=>{r.hostArchitecture='arm64'})
 await assert.rejects(verifyReview(f.review,f.directories,expected,now),/machine hostArchitecture differs/)
})
test('tampered or symlinked machine proof fails its reviewed hash/file check',async t=>{
 const f=await fixture(t),file=path.join(f.directories[0],'machine-check.json')
 fs.appendFileSync(file,' ')
 await assert.rejects(verifyReview(f.review,f.directories,expected,now),/machine-check.json reviewed hash mismatch/)
 fs.renameSync(file,path.join(f.root,'other-machine.json'));fs.symlinkSync(path.join(f.root,'other-machine.json'),file)
 await assert.rejects(verifyReview(f.review,f.directories,expected,now),/machine-check.json must be a regular file/)
})
test('offline witness must bind exact image and machine receipt hash',async t=>{
 const f=await fixture(t);await changeReceipt(f,0,'offline-rehearsal.json',r=>{r.imageId='sha256:'+'d'.repeat(64)})
 await assert.rejects(verifyReview(f.review,f.directories,expected,now),/offline witness image differs/)
 await changeReceipt(f,0,'offline-rehearsal.json',r=>{r.imageId=f.review.images[0].imageId;r.machineReceiptSha256='e'.repeat(64)})
 await assert.rejects(verifyReview(f.review,f.directories,expected,now),/offline witness machine receipt differs/)
})
test('automatic output cannot replace the required human offline witness and reset evidence',async t=>{
 const f=await fixture(t);await changeReceipt(f,0,'offline-rehearsal.json',r=>{r.witnessType='automatic'})
 await assert.rejects(verifyReview(f.review,f.directories,expected,now),/explicit human witness/)
 await changeReceipt(f,0,'offline-rehearsal.json',r=>{r.witnessType='human';r.cases[0].resetRepeated=false})
 await assert.rejects(verifyReview(f.review,f.directories,expected,now),/resetRepeated not witnessed/)
})
test('native status, cleanup, health and measurement time remain necessary even with correct hashes',async t=>{
 for(const [key,value,error]of [['strictBothPortHealth','FAIL',/strictBothPortHealth/],['cleanup','FAIL',/cleanup/],['coldHealthySeconds',91,/outside tested budget/],['finishedAt','not-a-date',/measurement times invalid/]]){
  const f=await fixture(t);await changeReceipt(f,0,'machine-check.json',r=>{r[key]=value})
  await assert.rejects(verifyReview(f.review,f.directories,expected,now),error)
 }
})

test('SPDX container subject is bound independently of its file checksum',async t=>{
 const f=await fixture(t),directory=f.directories[0],file=path.join(directory,'image.spdx.json'),sbom=JSON.parse(fs.readFileSync(file))
 sbom.packages[0].annotations[0].comment='ImageID: sha256:'+'d'.repeat(64)
 fs.writeFileSync(file,json(sbom));const hash=await fileHash(file);await rewrite(directory,m=>{m.sbomSha256=hash});await rehashBundle(directory)
 await assert.rejects(verifyBundle(directory,expected),/SPDX image annotation differs/)
})
test('Scout OCI config-digest and Trivy ImageID annotation subject forms both bind exact images',()=>{
 const id='sha256:'+'1'.repeat(64),base={spdxVersion:'SPDX-2.3',SPDXID:'SPDXRef-DOCUMENT',relationships:[{spdxElementId:'SPDXRef-DOCUMENT',relationshipType:'DESCRIBES',relatedSpdxElement:'SPDXRef-Image'}],packages:[{SPDXID:'SPDXRef-Image',primaryPackagePurpose:'CONTAINER',externalRefs:[{referenceType:'purl',referenceLocator:'pkg:oci/playground@'+id}]}]}
 verifySpdxSubject(base,id)
 const trivy=structuredClone(base);trivy.packages[0].externalRefs=[];trivy.packages[0].annotations=[{comment:'ImageID: '+id}];verifySpdxSubject(trivy,id)
 assert.throws(()=>verifySpdxSubject(base,'sha256:'+'2'.repeat(64)),/SPDX container identity differs/)
})
test('a library-only SPDX document cannot stand in for the container inventory',()=>{
 assert.throws(()=>verifySpdxSubject({spdxVersion:'SPDX-2.3',packages:[{SPDXID:'library'}]},'sha256:'+'1'.repeat(64)),/described SPDX container subject/)
})

test('reported Trivy scan errors cannot be treated as a zero-vulnerability result',()=>{
 const report=trivyReport();report.Errors=['OS vulnerability database scan failed']
 assert.throws(()=>vulnerabilityEntries(report),/scan error/)
 delete report.Errors;report.Results[0].Error='incomplete scanner'
 assert.throws(()=>vulnerabilityEntries(report),/scan error/)
})

test('exact Critical MiniZip component absence can pass only with separately approved proof and inventory',async t=>{
 const f=await fixture(t);const {proof}=await addCritical(f)
 assert.equal(proof.ownerApproval,false,'technical proposal itself has no release authority')
 const bundles=await verifyReview(f.review,f.directories,expected,now)
 assert.equal(bundles[0].entries[0].severity,'CRITICAL','raw Critical remains visible')
})
test('Critical component proof cannot be replaced with mitigation, a different package, or pending owner review',async t=>{
 for(const mutation of [
  item=>{item.dispositions[0].decision='mitigated'},
  item=>{item.dispositions[0].justification='risk accepted because this is training'},
  item=>{item.criticalComponentAbsenceApproved=false},
  item=>{item.dispositions[0].purl+='-other'}
 ]){
  const f=await fixture(t);await addCritical(f);mutation(f.review.images[0])
  await assert.rejects(verifyReview(f.review,f.directories,expected,now),/Critical|disposition/)
 }
})
test('a reused or tampered Critical proof cannot qualify another exact image',async t=>{
 const f=await fixture(t);await addCritical(f)
 const file=path.join(f.directories[0],'component-absence.json'),proof=JSON.parse(fs.readFileSync(file))
 proof.imageId='sha256:'+'d'.repeat(64);fs.writeFileSync(file,json(proof));f.review.images[0].componentAbsenceSha256=sha256(json(proof))
 await assert.rejects(verifyReview(f.review,f.directories,expected,now),/security evidence image differs/)
 proof.imageId=f.review.images[0].imageId;fs.writeFileSync(file,json(proof));f.review.images[0].componentAbsenceSha256=sha256(json(proof));fs.appendFileSync(file,' ')
 await assert.rejects(verifyReview(f.review,f.directories,expected,now),/component-absence.json reviewed hash mismatch/)
})
test('a component inventory with a MiniZip path or different archive cannot prove absence',async t=>{
 for(const mutation of [
  document=>{document.componentPathMatches.MiniZip=['usr/bin/minizip']},
  document=>{document.archiveSha256='d'.repeat(64)},
  document=>{document.relatedInstalledPackages.push({name:'libminizip1',version:'1'})}
 ]){
  const f=await fixture(t),{proof,inventory}=await addCritical(f);mutation(inventory)
  fs.writeFileSync(path.join(f.directories[0],'component-inventory.json'),json(inventory));proof.inventorySha256=sha256(json(inventory))
  fs.writeFileSync(path.join(f.directories[0],'component-absence.json'),json(proof));f.review.images[0].componentAbsenceSha256=sha256(json(proof))
  await assert.rejects(verifyReview(f.review,f.directories,expected,now),/affected component|archive differs|MiniZip package/)
 }
})
test('known synthetic secrets match exact full-file hashes, rules, lines, redacted representation and counts',async t=>{
 const f=await fixture(t),directory=f.directories[0],file=path.join(directory,'metadata.json'),metadata=JSON.parse(fs.readFileSync(file))
 const result=await addSecrets(directory,metadata,true);fs.writeFileSync(file,json(metadata));await refreshReviewedBundle(f)
 assert.equal((await verifyReview(f.review,f.directories,expected,now))[0].secrets.observedTotal,1)
 const publicBytes=['secret-inventory.json','secret-fixture-policy.json','secret-check.json'].map(name=>fs.readFileSync(path.join(directory,name),'utf8')).join('')
 assert.ok(!publicBytes.includes('PRIVATE_RAW_CODE_SENTINEL'))
 assert.ok(!publicBytes.includes('fixture=*****'))
 assert.equal(result.policy.ownerApproval,false)
 f.review.images[0].secretFixturePolicyApproved=false
 await assert.rejects(verifyReview(f.review,f.directories,expected,now),/fixture secret policy owner review missing/)
})
test('unknown secret, file changes, rule/line/match changes and extra counts fail exact fixture matching',async t=>{
 const f=await fixture(t),metadata=JSON.parse(fs.readFileSync(path.join(f.directories[0],'metadata.json'))),result=await addSecrets(f.directories[0],metadata,true)
 for(const [key,value]of [['path','/opt/ptk-playground/unexpected.js'],['fileSha256','e'.repeat(64)],['ruleId','other-rule'],['startLine',8],['redactedMatchSha256','e'.repeat(64)],['observedCount',2]]){
  const check=structuredClone(result.check);check.findings[0][key]=value
  assert.throws(()=>matchSecretFindings(result.policy,check,result.inventory),/unexpected secret|count drift|line range/)
 }
 const check=structuredClone(result.check);check.findings=[]
 assert.throws(()=>matchSecretFindings(result.policy,check,result.inventory),/expected fixture finding missing/)
})
test('reused image, tampered policy and false secret receipt counts fail before publication',async t=>{
 const f=await fixture(t),directory=f.directories[0],metadata=JSON.parse(fs.readFileSync(path.join(directory,'metadata.json'))),result=await addSecrets(directory,metadata,true)
 fs.writeFileSync(path.join(directory,'metadata.json'),json(metadata));await refreshReviewedBundle(f)
 const policyFile=path.join(directory,'secret-fixture-policy.json');fs.appendFileSync(policyFile,' ')
 assert.throws(()=>verifySecretEvidence(directory,metadata),/reviewed hash mismatch/)
 fs.writeFileSync(policyFile,json(result.policy));result.check.imageId='sha256:'+'e'.repeat(64)
 fs.writeFileSync(path.join(directory,'secret-check.json'),json(result.check));metadata.secretCheckSha256=sha256(json(result.check))
 assert.throws(()=>verifySecretEvidence(directory,metadata),/security evidence image differs/)
 result.check.imageId=metadata.imageId;result.check.policyMatchedCount=0
 fs.writeFileSync(path.join(directory,'secret-check.json'),json(result.check));metadata.secretCheckSha256=sha256(json(result.check))
 assert.throws(()=>verifySecretEvidence(directory,metadata),/matched secret total inconsistent/)
})
test('secret sanitizer rejects unredacted raw Match and mismatched actual image file bytes',()=>{
 const imageId='sha256:'+'1'.repeat(64),imagePath='/opt/ptk-playground/passive/example.js',raw={SchemaVersion:2,ArtifactType:'container_image',Metadata:{ImageID:imageId},Results:[{Target:imagePath,Secrets:[{RuleID:'fake',StartLine:1,EndLine:1,Match:'this is synthetic unredacted text'}]}]},definitions={schema:'ptk-playground-secret-fixture-definitions/v1',expectedTotal:0,entries:[]},context={imageId,platform:'linux/amd64',archiveSha256:'a'.repeat(64),rawReportSha256:'b'.repeat(64)}
 assert.throws(()=>sanitizeSecretReport(raw,definitions,context,{}),/unredacted secret Match/)
 raw.Results[0].Secrets[0].Match='synthetic=*****'
 const entry={path:imagePath,fileSha256:'a'.repeat(64),ruleId:'fake',startLine:1,endLine:1,redactedMatchSha256:sha256('synthetic=*****'),expectedCount:1,fixturePurpose:'Synthetic fixture for a full-byte integrity negative control'}
 definitions.entries=[entry];definitions.expectedTotal=1
 assert.throws(()=>sanitizeSecretReport(raw,definitions,context,{[imagePath]:{fileSha256:'c'.repeat(64)}}),/fixture image file hash differs/)
})

test('raw secret results cannot be accidentally uploaded as the public advisory report',async t=>{
 const f=await fixture(t),directory=f.directories[0],file=path.join(directory,'cves.json'),scan=JSON.parse(fs.readFileSync(file))
 scan.Results.push({Target:'/opt/ptk-playground/passive/example.js',Class:'secret',Secrets:[{RuleID:'synthetic'}]})
 fs.writeFileSync(file,json(scan));await rewrite(directory,m=>{m.scanSha256=sha256(json(scan))});await rehashBundle(directory)
 await assert.rejects(verifyBundle(directory,expected),/private secret findings must not appear/)
})
test('compressed size receipt and120MBbudget cannot be bypassed with metadata alone',async t=>{
 const f=await fixture(t);await rewrite(f.directories[0],m=>{m.compressedBytes++})
 await assert.rejects(verifyBundle(f.directories[0],expected),/compressed byte receipt differs/)
})
test('canonical CI cannot use a local unpacked budget exception',async t=>{
 const f=await fixture(t);await rewrite(f.directories[0],m=>{m.unpackedBytes=305369919});await refreshReviewedBundle(f)
 f.review.images[0].sizeBudgetException={approved:true,imageId:f.review.images[0].imageId,unpackedBytes:305369919,reason:'Local immutable derivative layers retained for exact candidate testing.'}
 await assert.rejects(verifyReview(f.review,f.directories,expected,now),/canonical CI unpacked image exceeds/)
})
test('oversized frozen local images require an explicit exact-image and exact-byte owner exception',async t=>{
 const f=await fixture(t),selection={origin:'local-frozen',sourceSha:expected.sourceSha,version:expected.version,candidateId:'local-c09a0df3c44f',sourceManifestSha256:'f'.repeat(64)}
 Object.assign(f.review,{origin:'local-frozen',candidateId:selection.candidateId,sourceManifestSha256:selection.sourceManifestSha256,sourceDirty:true})
 for(let index=0;index<2;index++){
  await rewrite(f.directories[index],m=>{Object.assign(m,{origin:'local-frozen',candidateId:selection.candidateId,sourceManifestSha256:selection.sourceManifestSha256,sourceDirty:true,unpackedBytes:index===1?305369919:299000000})})
  await refreshReviewedBundle(f,index)
 }
 await assert.rejects(verifyReview(f.review,f.directories,selection,now),/budget exception not approved/)
 const item=f.review.images[1];item.sizeBudgetException={approved:true,imageId:item.imageId,unpackedBytes:305369919,reason:'Owner accepts the measured extra immutable derivative layers for this exact local image.'}
 assert.equal((await verifyReview(f.review,f.directories,selection,now)).length,2)
 item.sizeBudgetException.approved=false
 await assert.rejects(verifyReview(f.review,f.directories,selection,now),/budget exception not approved/)
 item.sizeBudgetException.approved=true;item.sizeBudgetException.imageId='sha256:'+'e'.repeat(64)
 await assert.rejects(verifyReview(f.review,f.directories,selection,now),/size exception image differs/)
 item.sizeBudgetException.imageId=item.imageId;item.sizeBudgetException.unpackedBytes--
 await assert.rejects(verifyReview(f.review,f.directories,selection,now),/size exception bytes differ/)
})


async function localPlatformFixture(t,amd64Only=true) {
 const f=await fixture(t)
 const selection={origin:'local-frozen',sourceSha:expected.sourceSha,version:expected.version,candidateId:'local-'+ 'f'.repeat(12),sourceManifestSha256:'f'.repeat(64),...(amd64Only?{platforms:['linux/amd64']}:{})}
 Object.assign(f.review,{origin:'local-frozen',candidateId:selection.candidateId,sourceManifestSha256:selection.sourceManifestSha256,sourceDirty:true})
 if(amd64Only) f.review.platforms=['linux/amd64']
 for(let index=0;index<(amd64Only?1:2);index++){
  await rewrite(f.directories[index],metadata=>Object.assign(metadata,{origin:'local-frozen',candidateId:selection.candidateId,sourceManifestSha256:selection.sourceManifestSha256,sourceDirty:true,buildExecution:'local dependency-free derivative'}))
  f.review.images[index].metadataSha256=await fileHash(path.join(f.directories[index],'metadata.json'))
 }
 if(amd64Only){f.review.images=f.review.images.slice(0,1);f.directories=f.directories.slice(0,1)}
 return {...f,selection}
}
test('explicit reviewed local AMD64-only release passes without any ARM64 bundle',async t=>{
 const f=await localPlatformFixture(t)
 fs.rmSync(path.join(f.root,'arm64'),{recursive:true})
 const bundles=await verifyReview(f.review,f.directories,f.selection,now)
 assert.deepEqual(bundles.map(bundle=>bundle.metadata.platform),['linux/amd64'])
 await assert.rejects(verifyReview(f.review,f.directories,{...f.selection,platforms:undefined},now),/platform selection differs|two exact/)
})
test('AMD64-only scope requires an exact explicit reviewed platform selection',async t=>{
 const f=await localPlatformFixture(t)
 for(const platforms of [undefined,[],['linux/arm64'],['linux/amd64','linux/amd64'],['linux/amd64','linux/arm64']]){
  const review=structuredClone(f.review)
  if(platforms===undefined)delete review.platforms;else review.platforms=platforms
  await assert.rejects(verifyReview(review,f.directories,f.selection,now),/explicit reviewed platform selection/)
 }
 for(const platforms of [[],['linux/arm64'],['linux/amd64','linux/amd64'],['linux/ppc64le']]){
  await assert.rejects(verifyReview(f.review,f.directories,{...f.selection,platforms},now),/unsupported explicit release platform selection/)
 }
 await assert.rejects(verifyReview(f.review,f.directories,{...f.selection,origin:'github-actions'},now),/local-only/)
})
test('explicit AMD64 scope still rejects an included extra ARM64 review or missing selected bundle',async t=>{
 const f=await localPlatformFixture(t)
 const extra=structuredClone(f.review);extra.images.push({...extra.images[0],platform:'linux/arm64'})
 await assert.rejects(verifyReview(extra,f.directories,f.selection,now),/one exact reviewed AMD64 image/)
 await assert.rejects(verifyReview(f.review,[],f.selection,now),/candidate platforms incomplete/)
})
test('AMD64-only release retains native-machine and physically offline witness gates',async t=>{
 for(const [file,change,pattern] of [
  ['machine-check.json',r=>{r.hostArchitecture='arm64'},/hostArchitecture differs/],
  ['machine-check.json',r=>{r.restartHealthySeconds=91},/outside tested budget/],
  ['offline-rehearsal.json',r=>{r.internetPhysicallyDisconnected=false},/not witnessed/],
  ['offline-rehearsal.json',r=>{r.sourceCheckoutAbsent=false},/not witnessed/]
 ]){
  const f=await localPlatformFixture(t);await changeReceipt(f,0,file,change)
  await assert.rejects(verifyReview(f.review,f.directories,f.selection,now),pattern)
 }
})
test('AMD64-only release retains exact advisory, secret-policy and owner-approval gates',async t=>{
 for(const [change,pattern] of [
  [f=>{f.review.approved=false},/not approved/],
  [f=>{f.review.images[0].dispositions=[]},/exact high-advisory/],
  [f=>{f.review.images[0].secretFixturePolicyApproved=false},/secret policy owner review/]
 ]){
  const f=await localPlatformFixture(t);change(f);await assert.rejects(verifyReview(f.review,f.directories,f.selection,now),pattern)
 }
})

async function publisherFixture(t,amd64Only=true,wrongDescriptor=false) {
 const f=await localPlatformFixture(t,amd64Only)
 f.review.reviewedAt=new Date(Date.now()-60000).toISOString()
 f.review.expiresAt=new Date(Date.now()+3600000).toISOString()
 const reviewFile=path.join(f.root,'review.json');fs.writeFileSync(reviewFile,json(f.review))
 const bin=path.join(f.root,'bin');fs.mkdirSync(bin)
 const configFile=path.join(f.root,'mock-config.json'),logFile=path.join(f.root,'docker-calls.jsonl')
 const images=f.review.images.map(image=>({imageId:image.imageId,arch:image.platform.split('/')[1],digest:'sha256:'+(image.platform.endsWith('amd64')?'9':'7').repeat(64)}))
 fs.writeFileSync(configFile,json({logFile,images,sourceSha:f.selection.sourceSha,version:f.selection.version,sourceManifestSha256:f.selection.sourceManifestSha256,wrongDescriptor}))
 const shim=[
  '#!/usr/bin/env node',
  "const fs=require('node:fs'),c=JSON.parse(fs.readFileSync(process.env.MOCK_DOCKER_CONFIG)),a=process.argv.slice(2);fs.appendFileSync(c.logFile,JSON.stringify(a)+'\\n');",
  "const out=v=>process.stdout.write(typeof v==='string'?v:JSON.stringify(v));",
  "if(a[0]==='image'&&a[1]==='load'){out('Loaded test archive');}",
  "else if(a[0]==='image'&&a[1]==='inspect'){const i=c.images.find(i=>i.imageId===a[2]);if(!i)process.exit(8);out([{Id:i.imageId,Os:'linux',Architecture:i.arch,Config:{Labels:{'io.ptklabs.playground.source-manifest-sha256':c.sourceManifestSha256,'org.opencontainers.image.version':c.version,'org.opencontainers.image.revision':c.sourceSha}}}]);}",
  "else if(a[0]==='image'&&a[1]==='tag'){}",
  "else if(a[0]==='image'&&a[1]==='push'){const i=c.images.find(i=>a[3].endsWith('-'+i.arch));if(!i)process.exit(9);out(i.digest+'\\n');}",
  "else if(a[0]==='buildx'&&a[1]==='imagetools'&&a[2]==='create'){if(!a.includes('--prefer-index=true'))process.exit(10);}",
  "else if(a[0]==='buildx'&&a[1]==='imagetools'&&a[2]==='inspect'){if(a.includes('--format'))out({digest:'sha256:'+'8'.repeat(64),manifests:c.images.map(i=>({digest:i.digest,platform:{os:'linux',architecture:c.wrongDescriptor?'arm64':i.arch}}))});else{const i=c.images.find(i=>a[3].endsWith('@'+i.digest));if(i)out({config:{digest:i.imageId}});else{process.stderr.write('manifest unknown');process.exit(1);}}}",
  "else process.exit(11);"
 ].join('\n')+'\n'
 fs.writeFileSync(path.join(bin,'docker'),shim,{mode:0o755})
 const cli=fileURLToPath(new URL('../scripts/publish-local-image.mjs',import.meta.url))
 const args=[cli,'publish',reviewFile,sha256(fs.readFileSync(reviewFile)),f.directories[0],amd64Only?'-':f.directories[1],f.selection.sourceSha,'1.1.0',f.selection.candidateId,f.selection.sourceManifestSha256,...(amd64Only?['--platform=linux/amd64']:[])]
 const env={...process.env,PATH:bin+path.delimiter+process.env.PATH,MOCK_DOCKER_CONFIG:configFile,PTK_PLAYGROUND_RELEASE_AUTHORIZATION:'publish-ghcr-1.1.0'}
 return {...f,args,env,logFile,cli,reviewFile}
}
test('local publisher promotes only the explicitly reviewed AMD64 image and one-entry index',async t=>{
 const f=await publisherFixture(t)
 execFileSync(process.execPath,f.args,{cwd:f.root,env:f.env,stdio:'pipe'})
 const calls=fs.readFileSync(f.logFile,'utf8').trim().split('\n').map(JSON.parse)
 assert.ok(!calls.some(call=>call.some(arg=>String(arg).includes('-arm64'))))
 assert.equal(calls.filter(call=>call[0]==='image'&&call[1]==='push').length,1)
 const index=calls.find(call=>call[0]==='buildx'&&call[2]==='create')
 assert.ok(index.includes('--prefer-index=true'))
 assert.equal(index.filter(arg=>arg.startsWith('ghcr.io/ptklabs/ptk-playground@')).length,1)
 const receipt=JSON.parse(fs.readFileSync(path.join(f.root,'release-promotion.json')))
 assert.deepEqual(receipt.supportedPlatforms,['linux/amd64'])
 assert.deepEqual(receipt.platforms.map(p=>p.platform),['linux/amd64'])
})
test('unchanged default local publisher still promotes and verifies both platform descriptors',async t=>{
 const f=await publisherFixture(t,false)
 execFileSync(process.execPath,f.args,{cwd:f.root,env:f.env,stdio:'pipe'})
 const receipt=JSON.parse(fs.readFileSync(path.join(f.root,'release-promotion.json')))
 assert.deepEqual(receipt.supportedPlatforms,['linux/amd64','linux/arm64'])
 const calls=fs.readFileSync(f.logFile,'utf8').trim().split('\n').map(JSON.parse)
 assert.equal(calls.filter(call=>call[0]==='image'&&call[1]==='push').length,2)
})
test('AMD64 publisher rejects an unexpected registry platform instead of recording success',async t=>{
 const f=await publisherFixture(t,true,true)
 assert.throws(()=>execFileSync(process.execPath,f.args,{cwd:f.root,env:f.env,stdio:'pipe'}),/Command failed/)
 assert.equal(fs.existsSync(path.join(f.root,'release-promotion.json')),false)
})
test('publisher rejects implicit omission, unknown flags and extra arguments before Docker mutation',async t=>{
 const f=await publisherFixture(t)
 for(const args of [
  f.args.slice(0,-1),
  [...f.args.slice(0,-1),'--platform=linux/arm64'],
  [...f.args,'extra'],
  f.args.map((value,index)=>index===5?'unexpected-arm64-directory':value)
 ]){
  assert.throws(()=>execFileSync(process.execPath,args,{cwd:f.root,env:f.env,stdio:'pipe'}),/Command failed/)
  assert.equal(fs.existsSync(f.logFile),false)
 }
})


function excludeOfflineForOwner(f) {
 f.review.offlineValidation={required:false,reason:'Owner explicitly excluded network and offline tests from this internet-enabled workshop image release.',decisionReference:'Explicit owner instruction in release chat, 11 November 2026'}
 for(const item of f.review.images)item.offlineRehearsalSha256=null
}
test('explicit owner-scoped AMD64 release requires no offline witness or network test',async t=>{
 const f=await localPlatformFixture(t);excludeOfflineForOwner(f)
 fs.rmSync(path.join(f.directories[0],'offline-rehearsal.json'))
 assert.equal((await verifyReview(f.review,f.directories,f.selection,now)).length,1)
})
test('offline exclusion requires a real reason and owner decision reference in the hashed review',async t=>{
 for(const change of [f=>{f.review.offlineValidation.reason=''},f=>{f.review.offlineValidation.decisionReference=''},f=>{f.review.offlineValidation.required=true}]){
  const f=await localPlatformFixture(t);excludeOfflineForOwner(f);change(f)
  await assert.rejects(verifyReview(f.review,f.directories,f.selection,now),/offline exclusion|offline validation policy/)
 }
})
test('owner offline exclusion cannot change the default local or canonical CI release scope',async t=>{
 const local=await localPlatformFixture(t,false);excludeOfflineForOwner(local)
 await assert.rejects(verifyReview(local.review,local.directories,local.selection,now),/explicit AMD64-only scope/)
 const ci=await fixture(t);excludeOfflineForOwner(ci)
 await assert.rejects(verifyReview(ci.review,ci.directories,expected,now),/local-only/)
})
test('excluded offline validation cannot falsely attach a human witness PASS',async t=>{
 const f=await localPlatformFixture(t);excludeOfflineForOwner(f);f.review.images[0].offlineRehearsalSha256='a'.repeat(64)
 await assert.rejects(verifyReview(f.review,f.directories,f.selection,now),/must not claim a witness receipt/)
})
test('offline exclusion preserves exact native, health and restart evidence',async t=>{
 for(const change of [r=>{r.hostArchitecture='arm64'},r=>{r.strictBothPortHealth='FAIL'},r=>{r.restartHealthySeconds=91}]){
  const f=await localPlatformFixture(t);excludeOfflineForOwner(f);await changeReceipt(f,0,'machine-check.json',change)
  await assert.rejects(verifyReview(f.review,f.directories,f.selection,now),/machine .*differs|machine .*not passed|outside tested budget/)
 }
})
test('offline exclusion preserves browser journey, secrets and exact advisory review gates',async t=>{
 for(const change of [async f=>{await rewrite(f.directories[0],m=>{m.checks.browserJourney=false})},async f=>{f.review.images[0].secretFixturePolicyApproved=false},async f=>{f.review.images[0].dispositions=[]}]){
  const f=await localPlatformFixture(t);excludeOfflineForOwner(f);await change(f)
  await assert.rejects(verifyReview(f.review,f.directories,f.selection,now),/browserJourney not passed|secret policy owner review|exact high-advisory/)
 }
})
test('only the two owner-recognized local registries are accepted and CI remains GHCR',async t=>{
 const f=await localPlatformFixture(t);excludeOfflineForOwner(f)
 f.review.registry='dpodgurskiy/ptk-playground';assert.equal((await verifyReview(f.review,f.directories,f.selection,now)).length,1)
 f.review.registry='attacker.example/ptklabs/ptk-playground';await assert.rejects(verifyReview(f.review,f.directories,f.selection,now),/unsupported local publication registry/)
 const ci=await fixture(t);ci.review.registry='dpodgurskiy/ptk-playground';await assert.rejects(verifyReview(ci.review,ci.directories,expected,now),/ghcr.io/)
})
test('Docker Hub publisher promotes only the owner-reviewed AMD64 image and records its actual registry',async t=>{
 const f=await publisherFixture(t);excludeOfflineForOwner(f);f.review.registry='dpodgurskiy/ptk-playground'
 fs.writeFileSync(f.reviewFile,json(f.review));f.args[3]=sha256(fs.readFileSync(f.reviewFile));f.env.PTK_PLAYGROUND_RELEASE_AUTHORIZATION='publish-dockerhub-1.1.0'
 execFileSync(process.execPath,f.args,{cwd:f.root,env:f.env,stdio:'pipe'})
 const calls=fs.readFileSync(f.logFile,'utf8').trim().split('\n').map(JSON.parse)
 assert.equal(calls.filter(c=>c[0]==='image'&&c[1]==='push').length,1)
 assert.ok(calls.some(c=>c[0]==='image'&&c[1]==='push'&&c[3]==='dpodgurskiy/ptk-playground:1.1.0-amd64'))
 const index=calls.find(c=>c[0]==='buildx'&&c[2]==='create')
 assert.ok(index.includes('dpodgurskiy/ptk-playground:1.1.0'))
 assert.ok(index.includes('--prefer-index=true'))
 assert.ok(!calls.some(c=>c.some(a=>String(a).includes('ghcr.io')||String(a).includes('-arm64'))))
 const receipt=JSON.parse(fs.readFileSync(path.join(f.root,'release-promotion.json')))
 assert.equal(receipt.image,'dpodgurskiy/ptk-playground')
 assert.deepEqual(receipt.supportedPlatforms,['linux/amd64'])
})
test('GHCR authorization cannot authorize a Docker Hub write',async t=>{
 const f=await publisherFixture(t);excludeOfflineForOwner(f);f.review.registry='dpodgurskiy/ptk-playground'
 fs.writeFileSync(f.reviewFile,json(f.review));f.args[3]=sha256(fs.readFileSync(f.reviewFile))
 assert.throws(()=>execFileSync(process.execPath,f.args,{cwd:f.root,env:f.env,stdio:'pipe'}),/Command failed/)
 assert.equal(fs.existsSync(f.logFile),false)
})
