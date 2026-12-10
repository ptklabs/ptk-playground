#!/usr/bin/env node
// Used only by the explicitly dispatched CI candidate job.
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import {execFileSync} from 'node:child_process'
import {fileHash, vulnerabilityEntries, VERSION, jsonRecord, checksumDocument} from './image-release.mjs'
import {prepareSecretEvidence} from './prepare-image-secrets.mjs'
const run=(command,args,options={})=>execFileSync(command,args,{encoding:'utf8',stdio:['ignore','pipe','pipe'],...options})
const json=jsonRecord
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))
const [bundle,image,arch]=process.argv.slice(2)
assert.ok(bundle && image && ['amd64','arm64'].includes(arch))
assert.equal(process.platform,'linux')
assert.equal(process.arch,arch==='amd64'?'x64':'arm64','native host architecture required')
assert.match(process.env.GITHUB_SHA||'',/^[a-f0-9]{40}$/)
assert.match(process.env.RELEASE_VERSION||'',VERSION)
assert.equal(JSON.parse(fs.readFileSync('package.json','utf8')).name,'@ptklabs/ptk-playground')
assert.equal(JSON.parse(fs.readFileSync('package.json','utf8')).version,process.env.RELEASE_VERSION)
const inspected=JSON.parse(run('docker',['image','inspect',image]))[0]
assert.equal(inspected.Os+'/'+inspected.Architecture,'linux/'+arch)
assert.equal(inspected.Config.User,'node')
assert.deepEqual(inspected.Config.Cmd,['node','passive/server.mjs'])
assert.deepEqual(inspected.Config.Healthcheck.Test,['CMD','node','passive/healthcheck.mjs'])
const name='ptk-playground-candidate-'+arch+'-'+process.env.GITHUB_RUN_ID
const network=name+'-offline'
const checks={sourceChecks:true}
const contentObserver=`
const fs=require('fs'),assert=require('assert/strict');
assert.equal(process.getuid(),1000);
assert.equal(process.arch,${JSON.stringify(arch==='amd64'?'x64':'arm64')});
for(const f of ['.git','.github','.codex','.env','docs','release','test','scripts','node_modules/playwright','node_modules/playwright-core'])assert.ok(!fs.existsSync(f),'private/dev path '+f);
for(const f of ['/usr/local/lib/node_modules/npm','/usr/local/bin/npm','/usr/local/bin/npx','/opt/yarn-v1.22.22','/usr/local/bin/yarn','/usr/local/bin/yarnpkg','/usr/local/lib/node_modules/corepack','/usr/local/bin/corepack'])assert.ok(!fs.existsSync(f),'runtime manager '+f);
for(const f of ['/usr/bin/mount','/usr/bin/umount'])if(fs.existsSync(f))assert.equal(fs.statSync(f).mode&0o6000,0,'SUID/SGID '+f);
assert.equal(process.env.LC_ALL,'C');assert.equal(process.env.LANG,'C');
assert.equal(require('./package.json').version,${JSON.stringify(process.env.RELEASE_VERSION)});
assert.equal(require('./node_modules/sql.js/package.json').version,'1.14.2');
assert.ok(fs.readFileSync('node_modules/sql.js/dist/sql-wasm.wasm').subarray(0,4).equals(Buffer.from([0,97,115,109])));
console.log(JSON.stringify({uid:process.getuid(),arch:process.arch,version:require('./package.json').version,managersAbsent:true}));
`
run('docker',['run','--rm','--pull=never','--network=none','--read-only','--cap-drop=ALL','--security-opt=no-new-privileges',image,'node','-e',contentObserver])
checks.content=true
let started=false,networkCreated=false
const waitHealthy=async()=>{
 const start=Date.now()
 while(Date.now()-start<90000){
   const state=JSON.parse(run('docker',['inspect',name]))[0].State
   if(state.Health?.Status==='healthy')return Date.now()-start
   if(!state.Running)throw Error('candidate stopped before health')
   await pause(500)
 }
 throw Error('strict container health did not pass within90seconds')
}
try{
 run('docker',['network','create',network]);networkCreated=true
 run('docker',['run','--detach','--pull=never','--name',name,'--network',network,'--init','--read-only','--tmpfs','/tmp:rw,size=16m,mode=1777','--cap-drop','ALL','--security-opt','no-new-privileges','--publish','127.0.0.1:3080:3080','--publish','127.0.0.1:3443:3443',image]);started=true
 const coldReadyMs=await waitHealthy();checks.health=true
 const actual=JSON.parse(run('docker',['inspect',name]))[0]
 assert.equal(actual.Config.User,'node');assert.equal(actual.HostConfig.ReadonlyRootfs,true)
 assert.ok(actual.HostConfig.CapDrop.includes('ALL'));assert.ok(actual.HostConfig.SecurityOpt.some(value=>value.startsWith('no-new-privileges')))
 assert.ok(!actual.HostConfig.Privileged&&!actual.HostConfig.Binds?.length)
 assert.ok(Object.values(actual.HostConfig.PortBindings).every(values=>values.every(value=>value.HostIp==='127.0.0.1')))
 run(process.execPath,['scripts/container-smoke.mjs'],{stdio:'inherit'});checks.apiSmoke=true
 run(process.execPath,['--test','test/nidc-workshop.browser.test.mjs'],{stdio:'inherit',env:{...process.env,PTK_PLAYGROUND_TEST_ORIGIN:'http://localhost:3080'}});checks.browserJourney=true
 run('docker',['restart',name])
 const restartReadyMs=await waitHealthy()
 run(process.execPath,['scripts/container-smoke.mjs'],{stdio:'inherit'});checks.restart=true
 run('docker',['image','save','--output',path.join(bundle,'image.tar'),image])
 const gzip=execFileSync('gzip',['-n','-c',path.join(bundle,'image.tar')],{maxBuffer:150*1024*1024})
 fs.writeFileSync(path.join(bundle,'image.tar.gz'),gzip)
 fs.unlinkSync(path.join(bundle,'image.tar'))
 assert.ok(gzip.length<=120000000,'compressed image exceeds120MBbudget')
 assert.ok(inspected.Size<=300000000,'unpacked image exceeds300MBbudget')
 const archiveSha256=await fileHash(path.join(bundle,'image.tar.gz'))
 const secretEvidence=prepareSecretEvidence(bundle,path.join(process.env.RUNNER_TEMP,'private-secret-result.json'),'release/secret-fixture-definitions.json',{imageId:inspected.Id,platform:'linux/'+arch,archiveSha256},paths=>{
  const observer="const fs=require('fs'),crypto=require('crypto');const paths="+JSON.stringify(paths)+";console.log(JSON.stringify(Object.fromEntries(paths.map(p=>{const b=fs.readFileSync(p);return[p,{fileSha256:crypto.createHash('sha256').update(b).digest('hex'),bytes:b.length}]}))))"
  return JSON.parse(run('docker',['run','--rm','--pull=never','--network=none','--read-only','--cap-drop=ALL','--security-opt=no-new-privileges',image,'node','-e',observer]))
 })
 checks.secrets=true
 const metadata={...secretEvidence,rawVulnerabilityReportSha256:await fileHash(path.join(bundle,'cves.json')),schema:'ptk-playground-image-candidate/v1',origin:'github-actions',version:process.env.RELEASE_VERSION,sourceSha:process.env.GITHUB_SHA,candidateRunId:process.env.GITHUB_RUN_ID,candidateRunAttempt:process.env.GITHUB_RUN_ATTEMPT,platform:'linux/'+arch,nativePlatform:true,localTag:image,imageId:inspected.Id,unpackedBytes:inspected.Size,compressedBytes:gzip.length,checks,startup:{coldReadyMs,restartReadyMs},internalContainerNetwork:false,freshDisconnectedMachineRehearsal:'separate owner evidence required',scannedAt:new Date().toISOString(),scanner:'Trivy0.76.2',archiveSha256:await fileHash(path.join(bundle,'image.tar.gz')),sbomSha256:await fileHash(path.join(bundle,'image.spdx.json')),scanSha256:await fileHash(path.join(bundle,'cves.json'))}
 const entries=vulnerabilityEntries(JSON.parse(fs.readFileSync(path.join(bundle,'cves.json'),'utf8')))
 metadata.criticalAdvisories=entries.filter(entry=>entry.severity==='CRITICAL').length
 metadata.releaseApproved=false
 metadata.securityDisposition='Exact owner review of all Critical/High advisories and fixture policy is required'
 fs.writeFileSync(path.join(bundle,'metadata.json'),json(metadata))
 const names=['image.tar.gz','image.spdx.json','cves.json','metadata.json']
 const lines=[]
 for(const file of names)lines.push({file,sha256:await fileHash(path.join(bundle,file))})
 fs.writeFileSync(path.join(bundle,'CHECKSUMS.sha256'),checksumDocument(lines))
 console.log(json({platform:metadata.platform,imageId:metadata.imageId,checks,criticalAdvisories:metadata.criticalAdvisories,highAdvisories:entries.filter(entry=>entry.severity==='HIGH').length,releaseApproved:false}))
}finally{
 if(started){try{fs.writeFileSync(path.join(bundle,'container.log'),run('docker',['logs',name]))}catch{};run('docker',['rm','--force',name])}
 if(networkCreated)run('docker',['network','rm',network])
}
