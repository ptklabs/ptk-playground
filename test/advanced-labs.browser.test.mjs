import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { chromium } from 'playwright'
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const origin = 'http://127.0.0.1:41866'
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))

test('original Advanced controls execute real local source/sink flows and keep their page usable', { timeout: 90000 }, async t => {
  const server = spawn(process.execPath, ['passive/server.mjs'], { cwd: root, env: { ...process.env, PTK_PLAYGROUND_HOST: '127.0.0.1', PTK_PASSIVE_HTTP_PORT: '41866', PTK_PASSIVE_HTTPS_PORT: '41867' }, stdio: 'ignore' })
  let browser
  try {
    for (let i=0;i<100;i++) { try { if((await fetch(origin+'/healthz')).ok) break } catch {} if(i===99) throw Error('runtime unavailable'); await pause(100) }
    browser = await chromium.launch({ headless:true, chromiumSandbox:true })
    async function check(route, exercise) {
      const context=await browser.newContext(),page=await context.newPage(),errors=[],outside=[],dialogs=[]
      page.setDefaultTimeout(6000)
      page.on('pageerror',e=>errors.push(e.message))
      page.on('dialog',async d=>{dialogs.push(d.message());await d.dismiss()})
      await context.route('**/*',r=>{const u=new URL(r.request().url());if(['http:','https:'].includes(u.protocol)&&u.origin!==origin){outside.push(u.origin);return r.abort()}return r.continue()})
      try { assert.equal((await page.goto(origin+route)).status(),200);await exercise(page,dialogs);await pause(100);assert.deepEqual(errors,[],route);assert.deepEqual(outside,[],route) } finally { await context.close() }
    }
    await t.test('eval prepares and executes query, hash, cookie and storage sources through visible controls',()=>check('/sast/eval.advanced.html',async(page,dialogs)=>{
      await page.getByRole('button',{name:'Prime sources',exact:true}).click()
      for(const name of ['EXT: URLSearchParams','EXT: window.name','EXT: document.cookie','EXT: localStorage','EXT: sessionStorage']) {const count=dialogs.length;await page.getByRole('button',{name,exact:true}).click();assert.equal(dialogs.length,count+1,name);assert.match(await page.locator('#eval-status').textContent(),/Executed payload/)}
      await page.getByRole('button',{name:'Set hash payload',exact:true}).click();await page.waitForTimeout(100);const count=dialogs.length;await page.getByRole('button',{name:'EXT: location.hash',exact:true}).click();assert.equal(dialogs.length,count+1)
      await page.getByRole('link',{name:'Use query payload',exact:true}).click();await page.waitForLoadState('networkidle');const before=dialogs.length;await page.getByRole('button',{name:'EXT: document.referrer',exact:true}).click();assert.equal(dialogs.length,before+1,'same-origin referrer query is evaluated');assert.match(await page.locator('#eval-status').textContent(),/Executed payload from document.referrer/)
    }))
    await t.test('appendChild targets both native and jQuery fields correctly',()=>check('/sast/append_child.advanced.html',async page=>{
      const proof='<strong data-advanced-proof>Advanced append proof</strong>';await page.locator('#inline_appendchild_payload').fill(proof);await page.locator('#append-inline-2 button').click();assert.equal(await page.locator('#inline-appendchild-target strong[data-advanced-proof]').count(),1);await page.locator('#inline_appendchild_jquery_payload').fill(proof);await page.locator('#append-inline-3 button').click();assert.equal(await page.locator('#inline-appendchild-target strong[data-advanced-proof]').count(),2)
    }))
    await t.test('secondary document.write preserves the UI and writes the selected source in its preview',()=>check('/iast/iast_dom_xss_secondary_sources.advanced.html',async page=>{
      await page.locator('#payload').fill('<strong data-advanced-proof>Secondary source proof</strong>');await page.locator('#prime').click();await page.locator('#btn-write').click();assert.equal(await page.locator('#btn-inner').count(),1);await page.waitForFunction(()=>!!document.querySelector('#frame').contentDocument.querySelector('[data-advanced-proof]'))
    }))
    await t.test('response-field document.write follows the real Load button and preserves controls',()=>check('/iast/iast_response_field_reachability.advanced.html',async page=>{
      await page.locator('#btn-load').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Loaded response'));await page.locator('#btn-write').click();assert.equal(await page.locator('#btn-inner').count(),1);assert.ok(await page.locator('#write-preview').evaluate(f=>!!f.contentDocument.querySelector('[data-response-proof]')))
    }))
    await t.test('dynamic script loads real code from its offline prepared URL',()=>check('/iast/iast_dynamic_script_loading.advanced.html',async page=>{
      await page.locator('#btn-append').click();await page.waitForFunction(()=>document.body.dataset.ptkScriptLoaded==='true')
    }))
    await t.test('RTCDataChannel sends and receives the exact field value between local peers',()=>check('/iast/iast_realtime_exfiltration.advanced.html',async page=>{
      const value='PTK local RTC delivery proof';await page.locator('#message').fill(value);await page.locator('#btn-rtc').click();await page.waitForFunction(()=>/received through loopback RTCDataChannel/.test(document.querySelector('#channel-status').textContent),null,{timeout:13000});assert.equal(await page.locator('#channel-output').textContent(),value)
    }))
    await t.test('removed legacy APIs show a visible requirement instead of a dead control',()=>check('/sast/javascript_injection_taint.advanced.html',async page=>{
      const available=await page.evaluate(()=>typeof window.execScript==='function');if(!available){await page.locator('#jsi-execscript button').click();assert.match(await page.locator('#jsi-execscript-status').textContent(),/Static inspection only: execScript is unavailable/)}
    }))
    await t.test('the sanitizer combined lab runs the actual approved library',()=>check('/iast/iast_trusted_types_and_sanitizer_misuse.advanced.html',async page=>{
      assert.equal(await page.evaluate(()=>DOMPurify.version),'3.4.17');await page.locator('#payload').fill('<strong data-advanced-proof>Real sanitizer proof</strong>');await page.locator('#btn-dompurify').click();assert.equal(await page.locator('#sanitizer-output strong[data-advanced-proof]').count(),1);assert.match(await page.locator('#policy-status').textContent(),/Real DOMPurify 3.4.17/)
    }))
  } finally { if(browser)await browser.close();if(server.exitCode===null&&server.signalCode===null){const ended=new Promise(resolve=>server.once('exit',resolve));server.kill('SIGTERM');await Promise.race([ended,pause(3000)]);if(server.exitCode===null&&server.signalCode===null)server.kill('SIGKILL')} }
})
