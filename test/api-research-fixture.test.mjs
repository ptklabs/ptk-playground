import test from 'node:test'
import assert from 'node:assert/strict'
import {createApiResearchFixture} from './fixtures/api-research-app.mjs'
// Server-contract tests only. These direct requests are never used to create
// measured browser/scanner coverage; each owns a separate isolated app.
for(const mode of ['vulnerable','repaired','misleading','expired'])test(`isolated API fixture ${mode}`,async()=>{
 const app=await createApiResearchFixture({mode});try{
  const page=await fetch(app.origin),cookie=page.headers.get('set-cookie').split(';')[0],html=await page.text();assert.doesNotMatch(html,/<form|vulnerable|repaired|expired|misleading/)
  const baseline=await (await fetch(app.origin+app.reviewedGrant.path,{headers:{cookie}})).json(),anonymous=await (await fetch(app.origin+app.reviewedGrant.path)).json()
  assert.equal(baseline.context.signedIn,mode!=='expired');assert.equal(anonymous.context.signedIn,false)
  if(mode==='vulnerable')assert.equal(baseline.entry.content,anonymous.entry.content)
  else if(mode!=='expired')assert.notEqual(baseline.entry.content,anonymous.entry.content)
  const script=await(await fetch(app.origin+'/app.js')).text();assert.doesNotMatch(script,/vulnerable|repaired|misleading|expectedOutcome|Private planning memorandum/)
 }finally{await app.close()}
})
test('held-out variant changes route and response fields while preserving normal behavior',async()=>{
 const a=await createApiResearchFixture({renamed:true});try{const p=await fetch(a.origin),cookie=p.headers.get('set-cookie').split(';')[0],r=await(await fetch(a.origin+a.reviewedGrant.path,{headers:{cookie}})).json();assert.equal(r.viewer.present,true);assert.equal(typeof r.folio.document,'string');assert.equal(a.reviewedGrant.path,'/service/folio')}finally{await a.close()}
})
