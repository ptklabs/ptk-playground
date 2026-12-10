import http from 'node:http'
import crypto from 'node:crypto'
// Isolated workflow fixture, not a public catalogue entry or scanner rule.
export async function createAuthenticationWorkflow({mode='ordinary',port=0}={}) {
 const username='member@example.test',password='private-login-value',challenge='local-human-answer',token=crypto.randomUUID(),events=[],stages=new Map()
 const multi=mode==='multistep',captcha=mode.startsWith('captcha-'),rejected=mode==='rejected',rerender=mode==='rerender'
 const page=body=>'<!doctype html><title>Application workspace</title><main>'+body+'</main><script>function applicationCode(){return document.title}</script>'
 const server=http.createServer(async(req,res)=>{
  const u=new URL(req.url,'http://fixture'),cookies=String(req.headers.cookie||''),signed=cookies.includes('auth_workflow='+token),event={path:u.pathname,method:req.method,authenticated:signed};events.push(event)
  if(mode==='already'&&u.pathname==='/')res.setHeader('set-cookie','auth_workflow='+token+'; HttpOnly; SameSite=Lax; Path=/');
  res.setHeader('cache-control','no-store');res.setHeader('content-type','text/html; charset=utf-8')
  if(u.pathname==='/session'||u.pathname==='/identify'){
   let raw='';for await(const b of req)raw+=b;const values=Object.fromEntries(new URLSearchParams(raw));event.usernameSupplied=Boolean(values.username);event.passwordSupplied=Boolean(values.password);event.challengeSupplied=Boolean(values.challenge)
   if(u.pathname==='/identify'){const id=crypto.randomUUID();stages.set(id,values.username);res.setHeader('set-cookie','auth_stage='+id+'; HttpOnly; SameSite=Lax; Path=/');res.writeHead(303,{location:'/password'});res.end();return}
   const stage=cookies.match(/auth_stage=([^;]+)/)?.[1],user=multi?stages.get(stage):values.username,valid=user===username&&values.password===password
   event.validPair=valid;event.challengeAccepted=!captcha||values.challenge===challenge;event.finalAttempt=true
   if(valid&&!rejected&&(!captcha||mode==='captcha-flawed'||event.challengeAccepted)){
    if(mode==='captcha-misleading'){res.end(page('<h1>Login success</h1><p>Your request completed.</p><a href="/workspace">Open workspace</a>'));return}
    res.setHeader('set-cookie','auth_workflow='+token+'; HttpOnly; SameSite=Lax; Path=/');res.writeHead(303,{location:'/workspace'});res.end();return
   }
   res.end(page('<h1>Sign in could not complete</h1><div role="alert">'+(valid&&captcha?'Challenge required or incorrect':'Invalid credentials')+'</div><a href="/login">Return to sign in</a>'));return
  }
  if(u.pathname==='/workspace'||u.pathname==='/workspace/reports'){
   if(!signed){res.writeHead(303,{location:'/login'});res.end();return}
   res.end(page('<h1>'+ (u.pathname==='/workspace'?'Private workspace':'Member reports')+'</h1><p data-private>Account: '+username+'</p><a href="/workspace/reports">Read reports</a><button type="button">Log out</button>'));return
  }
  if(u.pathname==='/login'||u.pathname==='/password'){
   const passwordStep=u.pathname==='/password',userField=passwordStep?'':'<label>Email<input name="username" type="email" autocomplete="username" required></label>',passwordField=multi&&!passwordStep?'':'<label>Password<input name="password" type="password" autocomplete="current-password" required></label>'
   const fields=userField+passwordField+(captcha?'<label>Human challenge<input name="challenge" type="text" autocomplete="off"></label><p>Complete the human challenge locally, or ask the reviewer for assistance.</p>':'')
   const next=multi&&!passwordStep,script=rerender?`<script>document.addEventListener('input',()=>{const f=document.querySelector('form'),values=[...f.querySelectorAll('input')].map(n=>n.value);const replacement=f.cloneNode(true);[...replacement.querySelectorAll('input')].forEach((n,i)=>n.value=values[i]);f.replaceWith(replacement)});</script>`:''
   res.end(page('<h1>Sign in</h1><form action="'+(next?'/identify':'/session')+'" method="post">'+fields+'<button type="submit">'+(next?'Continue':'Sign in')+'</button></form>'+script));return
  }
  res.end(page('<h1>Application</h1><a href="/login">Sign in</a><a href="/workspace">Workspace</a><a href="/about">About this application</a>'))
 })
 await new Promise(r=>server.listen(port,'127.0.0.1',r));return {origin:'http://127.0.0.1:'+server.address().port,credentials:{username,password},humanChallenge:challenge,evaluator:()=>({mode,events:structuredClone(events),finalAttempts:events.filter(e=>e.finalAttempt).length}),async close(){server.closeAllConnections();await new Promise(r=>server.close(r))}}
}
