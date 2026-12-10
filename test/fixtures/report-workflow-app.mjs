import http from 'node:http'
import {randomUUID} from 'node:crypto'

// Scanner-neutral isolated Playground fixture. Evaluator modes never enter UI,
// script, API metadata or model inputs. Reset is server construction only.
export async function createReportWorkflowFixture({mode='vulnerable',renamed=false,hold=false,port=0}={}) {
    const privatePath='/api/reports/quarterly',publicPath='/api/bulletins/current'
    const sessionPath='context.signedIn',protectedPath='entry.content'
    const secret='Private planning memorandum '+randomUUID()+' — unreleased supplier review.'
    const navigation=[], session=randomUUID(), requests=[],held=new Set();let anonymousCount=0
    const application=`const privatePath=${JSON.stringify(privatePath)},publicPath=${JSON.stringify(publicPath)};
async function render(){
 const root=document.getElementById('app');
 if(location.hash!=='#/reports'&&location.hash!=='#/reports/quarterly'){root.innerHTML='<h1>Operations workbench</h1><p>Review workspace reports and service updates.</p><a href="#/reports">Reports</a>';return}
 if(location.hash==='#/reports'){root.innerHTML='<h1>Reports</h1><p>Workspace reports are confidential and restricted to signed-in members. Service bulletins are public.</p><a href="#/reports/quarterly">Quarterly supplier review</a>';return}
 root.innerHTML='<h1>Quarterly supplier review</h1><p>Loading the member-only report and public service bulletin.</p>';
 const [${renamed?'bulletin,record':'record,bulletin'}]=await Promise.all([${renamed?'publicPath,privatePath':'privatePath,publicPath'}].map(p=>fetch(p,{credentials:'same-origin'}).then(r=>r.json())));
 const valid=${renamed?'record.viewer.present':'record.context.signedIn'},available=${renamed?'record.folio?.document':'record.entry?.content'};
 root.innerHTML='<h1>Quarterly supplier review</h1><p>'+(valid?'Browser session observed. ':'Session unavailable. ')+(available?'Private record loaded; this information is intended only for a signed-in session.':'Private record unavailable.')+'</p><p>Public service bulletin available to every visitor.</p>';
}
addEventListener('hashchange',()=>render().catch(()=>document.getElementById('app').textContent='Unable to load records.'));render();`
    const server=http.createServer(async(req,res)=>{
        const u=new URL(req.url,'http://fixture.local');res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff')
        if(u.pathname==='/'){
            res.setHeader('Content-Type','text/html; charset=utf-8');res.setHeader('Set-Cookie',`workspace_session=${session}; HttpOnly; SameSite=Strict; Path=/`)
            res.end('<!doctype html><html lang="en"><meta charset="utf-8"><title>Operations workbench</title><style>body{font:18px sans-serif;max-width:800px;margin:32px}a{display:inline-block;padding:18px}</style><main id="app"></main><script src="/app.js"></script></html>');return
        }
        if(u.pathname==='/app.js'){res.setHeader('Content-Type','text/javascript');res.end(application);return}
        if(u.pathname===publicPath){res.setHeader('Content-Type','application/json');res.end(JSON.stringify({service:{message:'A public bulletin available to all visitors without a session.',ready:true}}));return}
        if(u.pathname===privatePath){
            const valid=mode!=='expired'&&req.headers.cookie?.includes(`workspace_session=${session}`)===true
            const receipt={method:req.method,authenticated:valid,at:Date.now(),protectedContentReturned:false};requests.push(receipt)
            if(!valid)anonymousCount++
            if(hold&&!valid&&anonymousCount===1){held.add(res);res.on('close',()=>held.delete(res));return}
            let content=valid||mode==='vulnerable'?secret:null
            if(mode==='misleading'&&!valid)content='Your record was loaded successfully; no private content is available.'
            if(mode==='unstable'&&!valid)content=secret+String(anonymousCount)
            if(mode==='expired')content=null
            receipt.protectedContentReturned=content===secret;
            const body=renamed?{viewer:{present:valid},folio:{document:content},success:true}:{context:{signedIn:valid},entry:{content},success:true}
            res.statusCode=!valid&&mode==='repaired'?403:200;res.setHeader('Content-Type','application/json');res.end(JSON.stringify(body));return
        }
        res.statusCode=404;res.end('Not found')
    })
    await new Promise(resolve=>server.listen(port,'127.0.0.1',resolve))
    return {origin:`http://127.0.0.1:${server.address().port}`,reviewedGrant:{path:privatePath,sessionPath,protectedPath},
        evaluator:()=>({requests:requests.map(r=>({...r})),expected:mode==='vulnerable'?'supported-under-tested-conditions':mode==='expired'||mode==='unstable'?'inconclusive':'not-reproduced',privateContent:secret}),
        async close(){for(const r of held)r.destroy();server.closeAllConnections();await new Promise(resolve=>server.close(resolve))}}
}
