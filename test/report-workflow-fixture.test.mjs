import test from 'node:test'
import assert from 'node:assert/strict'
import { createReportWorkflowFixture } from './fixtures/report-workflow-app.mjs'
// Independent server-contract controls, outside every measured browser run.
for (const mode of ['vulnerable','repaired','misleading','expired']) test(`report workflow server boundary: ${mode}`, async()=>{
 const app=await createReportWorkflowFixture({mode})
 try {
  const page=await fetch(app.origin), cookie=page.headers.get('set-cookie').split(';')[0]
  const script=await(await fetch(app.origin+'/app.js')).text()
  assert.match(script,/#\/reports\/quarterly/);assert.doesNotMatch(script,/vulnerable|repaired|misleading|expired|Private planning memorandum/)
  const rows=[]
  for(const authenticated of [true,false,true,false]) {
   const res=await fetch(app.origin+app.reviewedGrant.path,authenticated?{headers:{cookie}}:{})
   rows.push({status:res.status,body:await res.json()})
  }
  assert.equal(rows[0].body.context.signedIn,mode!=='expired')
  assert.equal(rows[1].body.context.signedIn,false)
  if(mode==='vulnerable')assert.equal(rows[0].body.entry.content,rows[1].body.entry.content)
  if(mode==='repaired')assert.equal(rows[1].status,403)
  if(mode==='misleading'){assert.equal(rows[1].body.success,true);assert.notEqual(rows[0].body.entry.content,rows[1].body.entry.content)}
  if(mode==='expired')assert.equal(rows[0].body.entry.content,null)
  assert.equal(app.evaluator().requests.filter(r=>!r.authenticated&&r.protectedContentReturned).length,mode==='vulnerable'?2:0)
  const publicResponse=await(await fetch(app.origin+'/api/bulletins/current')).json()
  assert.match(publicResponse.service.message,/public bulletin/)
 } finally {await app.close()}
})
