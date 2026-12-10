#!/usr/bin/env node
// Local frozen images are never represented as GitHub-built artifacts.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {execFileSync} from 'node:child_process'
import {verifyReview,sha256,HASH,PLATFORMS} from './image-release.mjs'
const [command,reviewFile,reviewSha,amd64,arm64,sourceSha,version,candidateId,sourceManifestSha256,platformFlag]=process.argv.slice(2)
const run=(args)=>execFileSync('docker',args,{encoding:'utf8',stdio:['ignore','pipe','pipe'],maxBuffer:4*1024*1024})
async function main(){
 assert.ok(process.argv.slice(2).length<=10,'unexpected publisher arguments')
 assert.ok(platformFlag===undefined||platformFlag==='--platform=linux/amd64','unknown platform selection flag')
 const amd64Only=platformFlag==='--platform=linux/amd64'
 const platforms=amd64Only?['linux/amd64']:[...PLATFORMS]
 assert.ok(amd64Only?arm64==='-':arm64&&arm64!=='-',amd64Only?'AMD64-only selection requires literal - for unused ARM64 directory':'both platform directories required by default')
 assert.ok(['verify','publish'].includes(command),'explicit verify or publish command required')
 assert.ok(reviewFile&&amd64&&arm64&&sourceSha&&version&&candidateId&&sourceManifestSha256,'REVIEW REVIEW_SHA256 AMD64_DIR ARM64_DIR SOURCE_SHA VERSION CANDIDATE_ID SOURCE_MANIFEST_SHA256 required')
 assert.match(reviewSha||'',HASH)
 const reviewBytes=fs.readFileSync(reviewFile)
 assert.equal(sha256(reviewBytes),reviewSha,'review file hash differs from selected approval')
 const expected={origin:'local-frozen',sourceSha,version,candidateId,sourceManifestSha256,...(amd64Only?{platforms}:{})}
 const review=JSON.parse(reviewBytes)
 const bundles=await verifyReview(review,amd64Only?[amd64]:[amd64,arm64],expected)
 const registry=review.registry
 const authorizationPrefix=registry==='dpodgurskiy/ptk-playground'?'publish-dockerhub-':'publish-ghcr-'
 for(const bundle of bundles)assert.ok(['local dependency-free derivative','local derivative with owner-approved Debian security updates'].includes(bundle.metadata.buildExecution),'actual local build method must be recorded')
 if(command==='verify'){console.log(JSON.stringify({verified:true,origin:'local-frozen',version,candidateId,sourceManifestSha256,supportedPlatforms:platforms,images:bundles.map(b=>({platform:b.metadata.platform,imageId:b.metadata.imageId})),published:false},null,2));return}
 assert.ok(!fs.existsSync('release-promotion.json'),'preserve existing release receipt; use a fresh working directory')
 assert.equal(process.env.PTK_PLAYGROUND_RELEASE_AUTHORIZATION,authorizationPrefix+version,'separate explicit local publication authorization required')
 for(const suffix of ['',...platforms.map(platform=>'-'+platform.split('/')[1])]){
   const tag=registry+':'+version+suffix
   try{run(['buildx','imagetools','inspect',tag,'--raw']);throw Error('Release tag already exists: '+tag)}
   catch(error){
     const stderr=String(error.stderr||'')
     if(!/(manifest unknown|no such manifest|manifest[^\n]*not found)/i.test(stderr))throw Error('Cannot prove release tag absent; refusing mutation: '+tag)
   }
 }
 const published=[]
 for(const bundle of bundles){
   run(['image','load','--input',path.join(bundle.directory,'image.tar.gz')])
   const inspected=JSON.parse(run(['image','inspect',bundle.metadata.imageId]))[0]
   assert.equal(inspected.Id,bundle.metadata.imageId)
   assert.equal(inspected.Os+'/'+inspected.Architecture,bundle.metadata.platform)
   assert.equal(inspected.Config.Labels?.['io.ptklabs.playground.source-manifest-sha256'],sourceManifestSha256)
   assert.equal(inspected.Config.Labels?.['org.opencontainers.image.version'],version)
   assert.equal(inspected.Config.Labels?.['org.opencontainers.image.revision'],sourceSha)
   const tag=registry+':'+version+'-'+inspected.Architecture
   run(['image','tag',inspected.Id,tag])
   const pushedDigest=run(['image','push','--quiet',tag]).trim()
   assert.match(pushedDigest,/^sha256:[a-f0-9]{64}$/,'push did not return an exact registry digest')
   const manifest=JSON.parse(run(['buildx','imagetools','inspect',registry+'@'+pushedDigest,'--raw']))
   assert.equal(manifest.config?.digest,inspected.Id,'pushed config differs from tested local image')
   published.push({platform:bundle.metadata.platform,imageId:inspected.Id,digest:pushedDigest,archiveSha256:bundle.metadata.archiveSha256,sbomSha256:bundle.metadata.sbomSha256,scanSha256:bundle.metadata.scanSha256})
 }
 run(['buildx','imagetools','create','--prefer-index=true','--tag',registry+':'+version,...published.map(item=>registry+'@'+item.digest)])
 const descriptor=JSON.parse(run(['buildx','imagetools','inspect',registry+':'+version,'--format','{{json .Manifest}}']))
 assert.match(descriptor.digest||'',/^sha256:[a-f0-9]{64}$/)
 assert.equal(descriptor.manifests?.length,platforms.length)
 assert.deepEqual(descriptor.manifests.map(item=>item.platform?.os+'/'+item.platform?.architecture).sort(),platforms,'published platform selection differs')
 for(const item of published)assert.equal(descriptor.manifests.find(m=>m.platform?.os+'/'+m.platform?.architecture===item.platform)?.digest,item.digest)
 const record={schema:'ptk-playground-local-release-promotion/v1',publishedAt:new Date().toISOString(),image:registry,version,indexDigest:descriptor.digest,origin:'local-frozen',buildExecutions:bundles.map(bundle=>({platform:bundle.metadata.platform,method:bundle.metadata.buildExecution})),candidateId,sourceSha,sourceDirty:review.sourceDirty,sourceManifestSha256,reviewSha256:reviewSha,supportedPlatforms:platforms,platforms:published,provenance:'Standalone local source/build receipts and SPDX retained; no GitHub build-origin attestation claimed',signature:'NOT PRODUCED by this local publisher',anonymousPullVerification:'PENDING: verify public pulls on native '+platforms.join(', ')+' before informing attendees'}
 fs.writeFileSync('release-promotion.json',JSON.stringify(record,null,2)+'\n',{flag:'wx'})
 console.log(JSON.stringify(record,null,2))
}
main().catch(error=>{console.error('Local frozen image release: '+error.message);process.exitCode=1})
