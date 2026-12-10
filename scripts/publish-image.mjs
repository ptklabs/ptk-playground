#!/usr/bin/env node
// Registry mutations are confined to the explicit "publish" command.
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import {execFileSync} from 'node:child_process'
import {verifyReview, SHA, VERSION, HASH, sha256} from './image-release.mjs'
const repository='ptklabs/ptk-playground'
const registry='ghcr.io'
const image=registry+'/'+repository
const run=(command,args)=>execFileSync(command,args,{encoding:'utf8',stdio:['ignore','pipe','pipe'],maxBuffer:4*1024*1024})
const jsonFile=file=>JSON.parse(fs.readFileSync(file,'utf8'))
const expected=()=>{
 const selection={sourceSha:process.env.RELEASE_SOURCE_SHA,version:process.env.RELEASE_VERSION,candidateRunId:process.env.CANDIDATE_RUN_ID,candidateRunAttempt:process.env.CANDIDATE_RUN_ATTEMPT}
 assert.match(selection.sourceSha||'',SHA);assert.match(selection.version||'',VERSION);assert.match(selection.candidateRunId||'',/^\d+$/)
 assert.equal(process.env.GITHUB_REPOSITORY,repository);assert.equal(process.env.GITHUB_REF,'refs/heads/main')
 assert.equal(process.env.RELEASE_IMAGE,image)
 return selection
}
async function github(route){
 const response=await fetch('https://api.github.com/repos/'+repository+route,{headers:{Authorization:'Bearer '+process.env.GH_TOKEN,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'},signal:AbortSignal.timeout(30000)})
 assert.equal(response.status,200,'GitHub candidate lookup failed, HTTP'+response.status)
 return response.json()
}
async function preflight(){
 const selection=expected()
 assert.equal(process.env.DEPENDENCY_APPROVAL,'CI_DOWNLOADS_REVIEWED','CI action/runtime downloads must be approved')
 assert.match(process.env.REVIEW_SHA256||'',HASH)
 assert.equal(sha256(fs.readFileSync('release/image-review.json')),process.env.REVIEW_SHA256,'review hash mismatch')
 const candidate=await github('/actions/runs/'+selection.candidateRunId)
 assert.equal(candidate.event,'workflow_dispatch');assert.equal(candidate.status,'completed');assert.equal(candidate.conclusion,'success')
 assert.equal(candidate.head_sha,selection.sourceSha);assert.equal(candidate.head_branch,'main')
 assert.equal(candidate.head_repository?.full_name,repository)
 assert.equal(candidate.path,'.github/workflows/release-image.yml','candidate workflow differs')
 assert.ok(Number.isInteger(candidate.run_attempt)&&candidate.run_attempt>0)
 fs.appendFileSync(process.env.GITHUB_ENV,'CANDIDATE_RUN_ATTEMPT='+candidate.run_attempt+'\n')
 console.log('Exact successful candidate run and selected review file verified; no registry mutation.')
}
async function registryClient(){
 assert.ok(process.env.GH_TOKEN && process.env.GITHUB_ACTOR)
 const basic=Buffer.from(process.env.GITHUB_ACTOR+':'+process.env.GH_TOKEN).toString('base64')
 const auth=await fetch('https://ghcr.io/token?service=ghcr.io&scope=repository:'+repository+':pull,push',{headers:{Authorization:'Basic '+basic},signal:AbortSignal.timeout(30000)})
 assert.equal(auth.status,200,'GHCR token request failed')
 const token=(await auth.json()).token
 assert.ok(typeof token==='string' && token.length>0,'GHCR access token missing')
 return async (reference,method='GET')=>{
   const response=await fetch('https://ghcr.io/v2/'+repository+'/manifests/'+reference,{method,headers:{Authorization:'Bearer '+token,Accept:'application/vnd.oci.image.index.v1+json, application/vnd.docker.distribution.manifest.list.v2+json, application/vnd.oci.image.manifest.v1+json, application/vnd.docker.distribution.manifest.v2+json'},signal:AbortSignal.timeout(30000)})
   return response
 }
}
async function exactManifest(client,reference){
 const response=await client(reference)
 assert.equal(response.status,200,'registry manifest lookup failed')
 const bytes=Buffer.from(await response.arrayBuffer())
 const digest=response.headers.get('docker-content-digest')
 assert.match(digest||'',/^sha256:[a-f0-9]{64}$/)
 assert.equal('sha256:'+sha256(bytes),digest,'registry manifest bytes/digest mismatch')
 return {digest,manifest:JSON.parse(bytes)}
}
async function publish(){
 const selection=expected()
 assert.ok(/^\d+$/.test(selection.candidateRunAttempt||''),'preflight candidate attempt missing')
 const review=jsonFile('release/image-review.json')
 const directories=['amd64','arm64'].map(arch=>'candidates/candidate-'+selection.version+'-'+arch)
 const bundles=await verifyReview(review,directories,selection)
 const client=await registryClient()
 // Fail closed: only an explicit404 permits a new tag. An auth/network error is not absence.
 for(const suffix of ['', '-amd64', '-arm64']){
   const response=await client(selection.version+suffix,'HEAD')
   assert.equal(response.status,404,'release tag already exists or absence cannot be proven: '+selection.version+suffix+' HTTP'+response.status)
 }
 const pushed=[]
 for(const bundle of bundles){
   run('docker',['image','load','--input',path.join(bundle.directory,'image.tar.gz')])
   const inspected=JSON.parse(run('docker',['image','inspect',bundle.metadata.imageId]))[0]
   assert.equal(inspected.Id,bundle.metadata.imageId)
   assert.equal(inspected.Os+'/'+inspected.Architecture,bundle.metadata.platform)
   const arch=inspected.Architecture
   const tag=image+':'+selection.version+'-'+arch
   run('docker',['image','tag',inspected.Id,tag])
   console.log('Pushing approved '+bundle.metadata.platform+' '+inspected.Id)
   run('docker',['image','push',tag])
   const result=await exactManifest(client,selection.version+'-'+arch)
   assert.equal(result.manifest.config?.digest,inspected.Id,'pushed image config differs from tested candidate')
   pushed.push({platform:bundle.metadata.platform,imageId:inspected.Id,digest:result.digest,archiveSha256:bundle.metadata.archiveSha256,sbomSha256:bundle.metadata.sbomSha256,scanSha256:bundle.metadata.scanSha256})
 }
 run('docker',['buildx','imagetools','create','--tag',image+':'+selection.version,...pushed.map(item=>image+'@'+item.digest)])
 const index=await exactManifest(client,selection.version)
 assert.ok(Array.isArray(index.manifest.manifests)&&index.manifest.manifests.length===2,'published index platform count differs')
 for(const item of pushed){
   const entry=index.manifest.manifests.find(entry=>entry.platform?.os+'/'+entry.platform?.architecture===item.platform)
   assert.equal(entry?.digest,item.digest,'index platform digest differs')
 }
 const record={schema:'ptk-playground-image-release-promotion/v1',publishedAt:new Date().toISOString(),image,version:selection.version,indexDigest:index.digest,sourceSha:selection.sourceSha,candidateRunId:selection.candidateRunId,candidateRunAttempt:selection.candidateRunAttempt,candidateRunUrl:'https://github.com/'+repository+'/actions/runs/'+selection.candidateRunId,reviewSha256:sha256(fs.readFileSync('release/image-review.json')),platforms:pushed,method:'Promoted exact tested image archives; no rebuild; platform config IDs preserved',anonymousPullVerification:'separate following job required'}
 fs.writeFileSync('release-promotion.json',JSON.stringify(record,null,2)+'\n')
 fs.appendFileSync(process.env.GITHUB_OUTPUT,'digest='+index.digest+'\n'+pushed.map(item=>item.platform.split('/')[1]+'_digest='+item.digest).join('\n')+'\n')
 console.log(JSON.stringify({image,indexDigest:index.digest,platforms:pushed},null,2))
}
const command=process.argv[2]
try {
 if(command==='preflight')await preflight()
 else if(command==='publish')await publish()
 else throw Error('explicit preflight or publish command required')
}catch(error){console.error('Image release: '+error.message);process.exitCode=1}
