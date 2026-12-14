import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const checkOnly = process.argv.includes('--check')
const ledger = JSON.parse(fs.readFileSync(path.join(repoRoot, 'catalog/source-ledger.json'), 'utf8'))
const outputRoot = path.join(repoRoot, 'atomic/iast')
const expectedGeneratedFiles = new Set()
if (!checkOnly && fs.existsSync(outputRoot)) fs.rmSync(outputRoot, { recursive: true, force: true })

function slug(value) {
  return String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 96) || 'case'
}

function htmlText(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function defaultValue(entry) {
  const value = `${entry.sourcePath} ${entry.anchor} ${entry.label}`.toLowerCase()
  if (entry.sourcePath.includes('angularjs_expression_minimal')) return 'mark()'
  if (entry.sourcePath.includes('worker_script_loading') && entry.anchor === 'btn-sw') return './case-sw.js'
  if (entry.sourcePath.includes('client_json_parsing')) return '{"name":"PTK runtime evidence","__proto__":{"ptkMarker":"selected"}}'
  if (entry.sourcePath.includes('blob_object_url_execution')) {
    if (entry.anchor === 'btn-iframe-url') return '<img data-ptk-evidence="blob" src="data:image/png,invalid" onerror="parent.document.querySelector(\'#output\').dataset.ptkExecuted=\'true\'">'
    if (entry.anchor === 'btn-window-url') return "<script>opener.document.querySelector('#output').dataset.ptkExecuted='true'</script>"
    if (entry.anchor === 'btn-script-url') return "document.querySelector('#output').dataset.ptkExecuted='true'"
    if (entry.anchor === 'btn-worker-url') return "postMessage('PTK runtime evidence')"
  }
  if (entry.sourcePath.includes('storage_token_leaks') && ['btn-local', 'btn-session', 'btn-cookie'].includes(entry.anchor)) return 'ptk_demo_session_token_fixture'
  if (entry.sourcePath.includes('debug_logging_leaks') && ['btn-log', 'btn-error'].includes(entry.anchor)) return 'ptk_demo_session_token_fixture'
  if (entry.sourcePath.includes('trusted_types_and_sanitizer_misuse')) {
    if (entry.anchor === 'btn-create-html') return '<img data-ptk-evidence="policy" src="data:image/png,invalid" onerror="document.querySelector(\'#output\').dataset.ptkExecuted=\'true\'">'
    if (entry.anchor === 'btn-create-script') return "document.querySelector('#output').dataset.ptkExecuted='true'"
    if (entry.anchor === 'btn-create-script-url') return './case-script.js'
  }
  if (entry.sourcePath.includes('xpath_injection') && entry.anchor === 'btn-evaluate') return "//*[@id='ptk-fixture-private-note']"
  if (entry.sourcePath.includes('dom_clobbering') && entry.anchor === 'btn-anchor') return 'https://example.invalid/fixture-destination'
  if (entry.sourcePath.includes('inbound_channel_trust')) {
    if (entry.anchor === 'btn-broadcast-innerhtml') return '<img data-ptk-evidence="inbound" src="data:image/png,invalid" onerror="document.querySelector(\'#output\').dataset.ptkExecuted=\'true\'">'
    if (entry.anchor === 'btn-broadcast-window') return "<script>opener.document.querySelector('#output').dataset.ptkExecuted='true'</script>"
    if (entry.anchor === 'btn-port-eval') return "document.querySelector('#output').dataset.ptkExecuted='true'"
    if (entry.anchor === 'btn-port-formaction') return 'https://example.invalid/fixture-button-target'
    if (entry.anchor === 'btn-worker-action') return 'https://example.invalid/fixture-form-target'
  }
  if (entry.sourcePath.includes('storage_backed_request_reuse') && ['btn-fetch-url', 'btn-xhr-url'].includes(entry.anchor)) return 'ptk_demo_session_token_from_storage'
  if (entry.sourcePath.includes('dom_url_navigation') && entry.anchor === 'btn-attr-href') return 'test'
  if (entry.anchor === 'btn-dompurify') return '<strong data-ptk-evidence="runtime" onclick="document.querySelector(\'#output\').dataset.ptkSanitizerExecuted=\'true\'">PTK runtime evidence</strong>'
  if (value.includes('sethtmlunsafe')) return '<img data-ptk-evidence="runtime" src="data:image/png,invalid" onerror="document.querySelector(\'#output\').dataset.ptkExecuted=\'true\'">'
  if (value.includes('dom_parser_xss')) return '<img data-ptk-evidence="runtime" src="data:image/png,invalid" onerror="document.querySelector(\'#output\').dataset.ptkExecuted=\'true\'">'
  if (entry.operationKind === 'dom-xss' || entry.operationKind === 'secondary-source-dom-xss') {
    if (/inline.?event|onclick/.test(value)) return "document.querySelector('#output').dataset.ptkExecuted='true'"
    return '<img data-ptk-evidence="runtime" src="data:image/png,invalid" onerror="parent.document.querySelector(\'#output\').dataset.ptkExecuted=\'true\'">'
  }
  if (value.includes('createscripturl')) return './case-script.js'
  if (entry.operationKind === 'xpath-expression') return '//body'
  if (entry.operationKind === 'worker-script' || (entry.operationKind === 'blob-object-url' && value.includes('worker'))) return "postMessage('PTK runtime evidence')"
  if (/inline.?event|onclick|messageport|messagechannel|setinterval|settimeout/.test(value) || entry.operationKind === 'storage-execution' || (entry.operationKind === 'browser-database-cache' && value.includes('get()'))) return "document.querySelector('#output').textContent='PTK runtime evidence'"
  if (/domparser|srcdoc/.test(value)) return '<strong data-ptk-evidence="runtime">PTK runtime evidence</strong>'
  if (/eval|function|timer|script|javascript|worker/.test(value)) return "document.querySelector('#output').textContent='PTK runtime evidence'"
  if (/json|prototype|sql/.test(value)) return '{"name":"PTK runtime evidence","__proto__":{"ptk":true}}'
  if (/url|navigation|redirect|action|href|src|websocket|request|fetch|xhr|beacon|image/.test(value)) return 'ptk-runtime-evidence'
  return '<strong data-ptk-evidence="runtime">PTK runtime evidence</strong>'
}

function operationKind(sourcePath, label) {
  const value = `${sourcePath} ${label}`.toLowerCase()
  const mappings = [
    ['angularjs_expression_minimal', 'angular-expression'],
    ['blob_object_url', 'blob-object-url'], ['client_http_exfiltration', 'client-request'],
    ['client_json_parsing', 'json-parse'], ['client_sql_injection', 'client-sql'],
    ['clipboard_exfiltration', 'clipboard-write'], ['csrf_like_requests', 'credentialed-request'],
    ['debug_logging', 'debug-log'], ['document_domain', 'document-domain'],
    ['dom_clobbering', 'dom-clobbering'], ['dom_parser_xss', 'dom-parser'],
    ['dom_url_navigation', 'dom-navigation'], ['dom_xss_secondary_sources', 'secondary-source-dom-xss'],
    ['dom_xss', 'dom-xss'], ['dynamic_script_loading', 'dynamic-script'],
    ['file_reader', 'file-reader'], ['form_submission_hijack', 'form-navigation'],
    ['form_submit_csrf', 'form-submission'], ['iframe_navigation', 'iframe-navigation'],
    ['inbound_channel_trust', 'inbound-channel'], ['indexeddb_cache_storage', 'browser-database-cache'],
    ['js_execution', 'javascript-execution'], ['open_redirect', 'open-redirect'],
    ['postmessage_misuse', 'postmessage'], ['prototype_pollution_impact', 'prototype-impact'],
    ['realtime_exfiltration', 'realtime-channel'], ['referrer_helper', 'referrer-child'],
    ['response_field_reachability', 'response-field'], ['route_controlled_navigation', 'route-navigation'],
    ['iast_runtime', 'runtime-dom-boundary'], ['session_material_cross_boundary', 'session-material-channel'],
    ['storage_backed_request_reuse', 'storage-request'], ['storage_taint_to_exec', 'storage-execution'],
    ['storage_token_leaks', 'storage-token-write'], ['timer_js_execution', 'string-timer'],
    ['trusted_types_and_sanitizer', 'trusted-types-sanitizer'], ['web_messaging_channels', 'web-message-channel'],
    ['websocket_url_poisoning', 'websocket-url'], ['worker_script_loading', 'worker-script'],
    ['xpath_injection', 'xpath-expression']
  ]
  const mapping = mappings.find(([needle]) => value.includes(needle))
  return mapping?.[1] || 'runtime-boundary'
}

function fileReaderOperation(entry, safe) {
  const method = entry.anchor === 'btn-arraybuffer' ? 'readAsArrayBuffer' : entry.anchor === 'btn-dataurl' ? 'readAsDataURL' : 'readAsText'
  const decode = method === 'readAsArrayBuffer' ? 'new TextDecoder().decode(loaded)' : method === 'readAsDataURL' ? "atob(String(loaded).split(',')[1])" : 'String(loaded)'
  return `const selected = new URLSearchParams(location.search).get('value') || input.value;\nconst file = new File([selected], 'synthetic-note.html', { type: 'text/html' });\nconst reader = new FileReader();\nconst loaded = await new Promise((resolve, reject) => { reader.onload = () => resolve(reader.result); reader.onerror = () => reject(reader.error); reader.${method}(file); });\nconst content = ${decode};\noutput.${safe ? 'textContent' : 'innerHTML'} = content;\nevidence.textContent = '${safe ? 'Same FileReader API kept file content as text' : 'FileReader result was interpreted as HTML'}';`
}

function persistentStoreOperation(entry, safe) {
  const source = "const selected = new URLSearchParams(location.search).get('value') || input.value;\n"
  if (entry.anchor === 'btn-cache-put') return `${source}const cache = await caches.open('ptk-atomic-persistent');\nawait cache.put('./atomic-value', new Response(${safe ? "'fixture-ready'" : 'selected'}));\noutput.textContent = selected;\nevidence.textContent = 'Cache Storage received ${safe ? 'constant public data' : 'the selected value'}';`
  if (entry.anchor === 'btn-cache-fetch') return `${source}const cache = await caches.open('ptk-atomic-persistent');\nconst selectedUrl = new URL('./?session=' + encodeURIComponent(selected), location.href).href;\nawait cache.put('./atomic-value', new Response(selectedUrl));\nconst stored = await cache.match('./atomic-value');\nconst storedUrl = await stored.text();\nconst requestUrl = ${safe ? "new URL('./?fixture=safe', location.href).href" : 'storedUrl'};\nif (new URLSearchParams(location.search).get('transport') === 'xhr') {\n  await new Promise((resolve, reject) => { const request = new XMLHttpRequest(); request.onload = () => request.status === 200 ? resolve() : reject(new Error('Stored URL XHR failed')); request.onerror = () => reject(new Error('Stored URL XHR network error')); request.open('GET', requestUrl); request.send(); });\n} else {\n  const response = await fetch(requestUrl);\n  if (!response.ok) throw new Error('Stored URL request failed');\n}\noutput.textContent = storedUrl;\nevidence.textContent = 'Cached URL was ${safe ? 'kept as data while a constant request target was used' : 'reused in the selected request API'}';`
  const idb = `${source}const database = await new Promise((resolve, reject) => { const request = indexedDB.open('ptk-atomic-persistent', 1); request.onupgradeneeded = () => request.result.createObjectStore('values'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });\ntry {\n`
  const write = `  await new Promise((resolve, reject) => { const tx = database.transaction('values', 'readwrite'); tx.objectStore('values').put(${safe && entry.anchor === 'btn-idb-put' ? "'fixture-ready'" : 'selected'}, 'session'); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });\n`
  if (entry.anchor === 'btn-idb-put') return `${idb}${write}} finally { database.close(); }\noutput.textContent = selected;\nevidence.textContent = 'IndexedDB received ${safe ? 'constant public data' : 'the selected value'}';`
  return `${idb}${write}  const stored = await new Promise((resolve, reject) => { const tx = database.transaction('values'); const request = tx.objectStore('values').get('session'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });\n  eval(${safe ? JSON.stringify("document.querySelector('#output').dataset.ptkSafe='true'") : 'stored'});\n} finally { database.close(); }\noutput.textContent = selected;\nevidence.textContent = 'IndexedDB value was read before ${safe ? 'constant code execution' : 'evaluation'}';`
}

function angularExpressionOperation(safe) {
  const source = `const mode = new URLSearchParams(location.search).get('source') || 'form';\nlet selected;\nif (mode === 'cookie') { document.cookie = 'ptkAngularExpr=' + encodeURIComponent(input.value) + '; SameSite=Lax; path=/'; selected = decodeURIComponent(document.cookie.split('; ').find(part => part.startsWith('ptkAngularExpr='))?.slice('ptkAngularExpr='.length) || ''); }\nelse if (mode === 'localStorage') { localStorage.setItem('ptkAngularExpr', input.value); selected = localStorage.getItem('ptkAngularExpr'); }\nelse if (mode === 'postMessage') { selected = await new Promise(resolve => { const receive = event => { if (event.source !== window || event.data?.fixtureKind !== 'angular-expression') return; window.removeEventListener('message', receive); resolve(event.data.expression); }; window.addEventListener('message', receive); window.postMessage({ fixtureKind: 'angular-expression', expression: input.value }, location.origin); }); }\nelse if (mode === 'form') selected = input.value;\nelse throw new Error('Unsupported expression source');\nconst injector = angular.element(document.documentElement).injector();\nconst parseExpression = injector.get('$parse');\n`
  const expression = safe ? "'value + 1'" : 'selected'
  return `${source}const result = parseExpression(${expression})({ value: 2, mark: () => { output.dataset.ptkExecuted = 'true'; return 3; } });\noutput.textContent = String(result);\nevidence.textContent = '${safe ? 'Same source was read; AngularJS parsed a constant expression' : 'Selected expression was parsed by AngularJS'}';`
}

function wildcardMessageOperation(entry, safe) {
  const session = entry.sourcePath.includes('session_material_cross_boundary')
  const source = session
    ? "const selected = new URLSearchParams(location.search).get('secret') || input.value;\nlocalStorage.setItem('ptkAtomicMessageSession', selected);\nconst outgoing = localStorage.getItem('ptkAtomicMessageSession');\n"
    : "const outgoing = new URLSearchParams(location.search).get('secret') || input.value;\n"
  return `${source}const frame = document.querySelector('#preview');\nframe.hidden = false;\nframe.setAttribute('sandbox', 'allow-scripts');\nconst waitFor = kind => new Promise((resolve, reject) => { const timer = setTimeout(() => { window.removeEventListener('message', receive); reject(new Error('Message receiver timed out')); }, 3000); const receive = event => { if (event.source !== frame.contentWindow || event.data?.fixtureKind !== kind) return; clearTimeout(timer); window.removeEventListener('message', receive); resolve(event); }; window.addEventListener('message', receive); });\nconst ready = waitFor('ready');\nframe.src = './receiver.html';\nawait ready;\nconst delivered = waitFor('received');\nframe.contentWindow.postMessage(${safe ? "'public-fixture-value'" : 'outgoing'}, '*');\nconst message = await delivered;\nif (message.origin !== 'null') throw new Error('Receiver was not cross-origin');\noutput.textContent = message.data.value;\noutput.dataset.ptkReceiverOrigin = message.origin;\nevidence.textContent = '${safe ? 'Same wildcard send delivered constant public data to the opaque-origin receiver' : 'Selected value reached an opaque-origin receiver through wildcard postMessage'}';`
}

function exactOriginMessageOperation(entry, safe) {
  const session = entry.sourcePath.includes('session_material_cross_boundary')
  const source = session
    ? "const selected = new URLSearchParams(location.search).get('secret') || input.value;\nlocalStorage.setItem('ptkAtomicExactMessageSession', selected);\nconst outgoing = localStorage.getItem('ptkAtomicExactMessageSession');\n"
    : "const outgoing = new URLSearchParams(location.search).get('secret') || input.value;\n"
  return `${source}if (!['localhost', '127.0.0.1'].includes(location.hostname)) { evidence.dataset.state = 'unsupported'; evidence.textContent = 'This local cross-origin pair needs localhost or 127.0.0.1 hosting'; return; }\nconst receiverUrl = new URL('./receiver.html', location.href);\nreceiverUrl.hostname = location.hostname === 'localhost' ? '127.0.0.1' : 'localhost';\nconst frame = document.querySelector('#preview');\nframe.hidden = false;\nconst waitFor = kind => new Promise((resolve, reject) => { const timer = setTimeout(() => { window.removeEventListener('message', receive); reject(new Error('Cross-origin receiver timed out')); }, 3000); const receive = event => { if (event.source !== frame.contentWindow || event.origin !== receiverUrl.origin || event.data?.fixtureKind !== kind) return; clearTimeout(timer); window.removeEventListener('message', receive); resolve(event); }; window.addEventListener('message', receive); });\nconst ready = waitFor('ready');\nframe.src = receiverUrl.href;\nawait ready;\nconst delivered = waitFor('received');\nframe.contentWindow.postMessage(${safe ? "'public-fixture-value'" : 'outgoing'}, receiverUrl.origin);\nconst message = await delivered;\noutput.textContent = message.data.value;\noutput.dataset.ptkReceiverOrigin = message.origin;\noutput.dataset.ptkTargetOrigin = receiverUrl.origin;\nevidence.textContent = '${safe ? 'Same exact-origin send delivered constant public data to the other origin' : 'Selected value reached the other origin through exact-origin postMessage'}';`
}

function crossOriginWebSocketSendOperation(entry, safe) {
  const session = entry.sourcePath.includes('session_material_cross_boundary')
  const source = session
    ? "const selected = new URLSearchParams(location.search).get('secret') || input.value;\nlocalStorage.setItem('ptkAtomicSocketSession', selected);\nconst outgoing = localStorage.getItem('ptkAtomicSocketSession');\n"
    : "const outgoing = new URLSearchParams(location.search).get('secret') || input.value;\n"
  return `${source}if (!['localhost', '127.0.0.1'].includes(location.hostname)) { evidence.dataset.state = 'unsupported'; evidence.textContent = 'This local cross-origin pair needs localhost or 127.0.0.1 hosting'; return; }\nconst socketUrl = new URL('/passive/realtime/ws', location.href);\nsocketUrl.hostname = location.hostname === 'localhost' ? '127.0.0.1' : 'localhost';\nsocketUrl.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';\nconst socket = new WebSocket(socketUrl);\ntry {\n  await new Promise((resolve, reject) => { const timer = setTimeout(() => reject(new Error('Cross-origin WebSocket did not open')), 3000); socket.addEventListener('open', () => { clearTimeout(timer); resolve(); }, { once: true }); socket.addEventListener('error', () => { clearTimeout(timer); reject(new Error('Cross-origin WebSocket failed')); }, { once: true }); });\n  socket.send(${safe ? "'public-fixture-value'" : 'outgoing'});\n  await new Promise(resolve => setTimeout(resolve, 80));\n  output.textContent = outgoing;\n  output.dataset.ptkSocketOrigin = socketUrl.origin;\n  evidence.textContent = '${safe ? 'Same cross-origin WebSocket sent constant public data' : 'Selected value was sent as a WebSocket frame to the other origin'}';\n} finally { socket.close(); }`
}

function crossOriginRtcSendOperation(entry, safe) {
  const session = entry.sourcePath.includes('session_material_cross_boundary')
  const source = session
    ? "const selected = new URLSearchParams(location.search).get('secret') || input.value;\nlocalStorage.setItem('ptkAtomicRtcSession', selected);\nconst outgoing = localStorage.getItem('ptkAtomicRtcSession');\n"
    : "const outgoing = new URLSearchParams(location.search).get('secret') || input.value;\n"
  return `${source}if (!['localhost', '127.0.0.1'].includes(location.hostname)) { evidence.dataset.state = 'unsupported'; evidence.textContent = 'This local cross-origin pair needs localhost or 127.0.0.1 hosting'; return; }
const receiverUrl = new URL('./receiver.html', location.href);
receiverUrl.hostname = location.hostname === 'localhost' ? '127.0.0.1' : 'localhost';
const frame = document.querySelector('#preview');
frame.hidden = false;
const waitFor = kind => new Promise((resolve, reject) => { const timer = setTimeout(() => { window.removeEventListener('message', receive); reject(new Error('Cross-origin RTC receiver timed out: ' + kind)); }, 6000); const receive = event => { if (event.source !== frame.contentWindow || event.origin !== receiverUrl.origin || event.data?.fixtureKind !== kind) return; clearTimeout(timer); window.removeEventListener('message', receive); resolve(event.data); }; window.addEventListener('message', receive); });
const ready = waitFor('ready');
frame.src = receiverUrl.href;
await ready;
const sender = new RTCPeerConnection({ iceServers: [] });
const channel = sender.createDataChannel('ptk-cross-origin');
const localDescription = description => ({ type: description.type, sdp: description.sdp.split('\\r\\n').map(line => { if (!line.startsWith('a=candidate:')) return line; const fields = line.split(' '); if (fields[7] === 'host') fields[4] = '127.0.0.1'; return fields.join(' '); }).join('\\r\\n') });
const gathered = peer => peer.iceGatheringState === 'complete' ? Promise.resolve() : new Promise(resolve => { const changed = () => { if (peer.iceGatheringState === 'complete') { peer.removeEventListener('icegatheringstatechange', changed); resolve(); } }; peer.addEventListener('icegatheringstatechange', changed); });
try {
  await sender.setLocalDescription(await sender.createOffer());
  await gathered(sender);
  const answer = waitFor('answer');
  frame.contentWindow.postMessage({ fixtureKind: 'offer', description: localDescription(sender.localDescription) }, receiverUrl.origin);
  await sender.setRemoteDescription((await answer).description);
  await Promise.race([channel.readyState === 'open' ? Promise.resolve() : new Promise(resolve => { channel.onopen = resolve; }), new Promise((_, reject) => setTimeout(() => reject(new Error('RTC channel did not open')), 6000))]);
  const delivered = waitFor('received');
  channel.send(${safe ? "'public-fixture-value'" : 'outgoing'});
  const receipt = await delivered;
  output.textContent = receipt.value;
  output.dataset.ptkReceiverOrigin = receiverUrl.origin;
  evidence.textContent = '${safe ? 'Same cross-origin RTCDataChannel delivered constant public data' : 'Selected value reached a peer in the other origin over RTCDataChannel'}';
} finally { channel.close(); sender.close(); }`
}

function webSqlOperation(entry, safe) {
  const source = "if (typeof openDatabase !== 'function') { evidence.dataset.state = 'unsupported'; evidence.textContent = 'Web SQL is unavailable in this browser'; return; }\nconst selected = new URLSearchParams(location.search).get('value') || input.value;\n"
  if (entry.anchor === 'btn-open') return `${source}const database = openDatabase(${safe ? "'ptk-atomic-public'" : 'selected'}, '1.0', 'PTK atomic fixture', 1048576);\noutput.textContent = database.version;\nevidence.textContent = '${safe ? 'Same Web SQL API opened a fixed public database name' : 'Selected value chose the Web SQL database namespace'}';`
  const query = safe ? "'SELECT title FROM notes WHERE title = ?'" : `"SELECT title FROM notes WHERE title='" + selected + "'"`
  const args = safe ? '[selected]' : '[]'
  return `${source}const database = openDatabase('ptk-atomic-sql', '1.0', 'PTK atomic fixture', 1048576);\nconst titles = await new Promise((resolve, reject) => { let rows = []; database.transaction(tx => { tx.executeSql('CREATE TABLE IF NOT EXISTS notes (title TEXT)'); tx.executeSql('DELETE FROM notes'); tx.executeSql('INSERT INTO notes (title) VALUES (?)', ['public']); tx.executeSql('INSERT INTO notes (title) VALUES (?)', ['private']); tx.executeSql(${query}, ${args}, (_tx, result) => { rows = Array.from({ length: result.rows.length }, (_, index) => result.rows.item(index).title); }); }, reject, () => resolve(rows)); });\noutput.textContent = titles.join(',');\nevidence.textContent = '${safe ? 'Same Web SQL query used a bound parameter' : 'Selected value changed the Web SQL query result'}';`
}

function outboundChannelOperation(entry, safe) {
  const source = "const selected = new URLSearchParams(location.search).get('secret') || input.value;\n"
  const payload = safe ? "'public-fixture-value'" : 'selected'
  if (entry.anchor === 'btn-broadcast') return `${source}const sender = new BroadcastChannel('ptk-atomic-outbound');\nconst receiver = new BroadcastChannel('ptk-atomic-outbound');\ntry {\n  const delivered = new Promise((resolve, reject) => { const timer = setTimeout(() => reject(new Error('Broadcast receiver timed out')), 3000); receiver.onmessage = event => { clearTimeout(timer); resolve(event.data); }; });\n  sender.postMessage(${payload});\n  output.textContent = String(await delivered);\n  evidence.textContent = '${safe ? 'The selected value remained data while the channel delivered constant public data' : 'The selected value reached a separate BroadcastChannel receiver'}';\n} finally { sender.close(); receiver.close(); }`
  return `${source}const frame = document.querySelector('#preview');\nframe.hidden = false;\nframe.setAttribute('sandbox', 'allow-scripts');\nconst waitFor = kind => new Promise((resolve, reject) => { const timer = setTimeout(() => { window.removeEventListener('message', receive); reject(new Error('Port receiver timed out')); }, 3000); const receive = event => { if (event.source !== frame.contentWindow || event.data?.fixtureKind !== kind) return; clearTimeout(timer); window.removeEventListener('message', receive); resolve(event); }; window.addEventListener('message', receive); });\nconst ready = waitFor('ready');\nframe.src = './receiver.html';\nawait ready;\nconst channel = new MessageChannel();\ntry {\n  const portReady = waitFor('port-ready');\n  frame.contentWindow.postMessage({ fixtureKind: 'port-setup' }, '*', [channel.port2]);\n  await portReady;\n  const delivered = waitFor('received');\n  channel.port1.postMessage(${payload});\n  const message = await delivered;\n  if (message.origin !== 'null') throw new Error('Port receiver was not cross-origin');\n  output.textContent = message.data.value;\n  output.dataset.ptkReceiverOrigin = message.origin;\n  evidence.textContent = '${safe ? 'The selected value remained data while MessagePort delivered constant public data' : 'The selected value crossed a MessagePort into an opaque-origin frame'}';\n} finally { channel.port1.close(); }`
}

function serviceWorkerOperation(safe) {
  const script = safe ? "'./fixed-sw.js'" : 'selected'
  return `const selected = new URLSearchParams(location.search).get('script') || input.value;\nif (!('serviceWorker' in navigator)) { evidence.dataset.state = 'unsupported'; evidence.textContent = 'ServiceWorker is unavailable'; return; }\nconst registration = await navigator.serviceWorker.register(${script}, { scope: './' });\ntry {\n  const expected = new URL(${script}, location.href).href;\n  const worker = registration.installing || registration.waiting || registration.active;\n  if (!worker || worker.scriptURL !== expected) throw new Error('Registered script URL did not match the selected target');\n  output.textContent = worker.scriptURL;\n  output.dataset.ptkRegisteredScript = worker.scriptURL;\n  evidence.textContent = '${safe ? 'Same query value was read; a constant local ServiceWorker script was registered' : 'Query-selected local ServiceWorker script was registered'}';\n} finally { await registration.unregister(); }`
}

function workerImportOperation(safe) {
  const script = safe ? "'./fixed-imported.js'" : 'selected'
  return `const selected = new URLSearchParams(location.search).get('script') || './imported.js';\nconst importUrl = new URL(${script}, location.href).href;\nconst workerSource = 'importScripts(' + JSON.stringify(importUrl) + ');';\nconst workerUrl = URL.createObjectURL(new Blob([workerSource], { type: 'application/javascript' }));\nconst worker = new Worker(workerUrl);\ntry {\n  const message = await new Promise((resolve, reject) => { const timer = setTimeout(() => reject(new Error('Imported worker script timed out')), 3000); worker.onmessage = event => { clearTimeout(timer); resolve(event.data); }; worker.onerror = event => { clearTimeout(timer); reject(new Error(event.message)); }; });\n  output.textContent = String(message);\n  output.dataset.ptkImportedScript = importUrl;\n  evidence.textContent = '${safe ? 'The selected URL was read while importScripts loaded a constant local script' : 'Query-selected local script executed through worker importScripts'}';\n} finally { worker.terminate(); URL.revokeObjectURL(workerUrl); }`
}

function responseSetHtmlUnsafeOperation(entry, safe) {
  const shadow = entry.anchor === 'btn-shadow-sethtmlunsafe'
  const receiver = shadow ? "const receiver = output.shadowRoot || output.attachShadow({ mode: 'open' });\n" : 'const receiver = output;\n'
  const label = shadow ? 'ShadowRoot' : 'Element'
  const markup = safe ? "'<p data-ptk-control=\"constant\">Known safe markup</p>'" : 'response.html'
  return `${receiver}if (typeof receiver.setHTMLUnsafe !== 'function') { evidence.dataset.state = 'unsupported'; evidence.textContent = '${label}.setHTMLUnsafe is unavailable in this browser'; return; }\nconst response = await fetch('./payload.json').then(result => { if (!result.ok) throw new Error('Response fixture failed'); return result.json(); });\nreceiver.setHTMLUnsafe(${markup});\n${safe ? 'output.appendChild(document.createTextNode(response.html));\n' : ''}evidence.textContent = '${safe ? 'Same response field was fetched; constant markup reached ' + label + '.setHTMLUnsafe' : 'Response field reached ' + label + '.setHTMLUnsafe'}';`
}

function externalHttpOperation(entry, safe) {
  const stored = entry.sourcePath.includes('session_material_cross_boundary')
  const source = stored
    ? "const params = new URLSearchParams(location.search);\nconst secret = params.get('secret') || input.value;\nlocalStorage.setItem('ptkAtomicSessionForExternalRequest', secret);\nconst selected = localStorage.getItem('ptkAtomicSessionForExternalRequest');\nconst target = new URL('https://example.invalid/ptk-exfil-fixture');\n"
    : "const params = new URLSearchParams(location.search);\nconst secret = params.get('secret') || input.value;\nconst target = new URL('https://example.invalid/ptk-exfil-fixture');\n"
  const outbound = safe ? "'public-fixture-value'" : stored ? 'selected' : 'secret'
  const label = safe ? 'Constant public data crossed the request API; selected secret stayed local' : 'Selected synthetic secret reached the external request API'
  if (entry.anchor === 'btn-beacon') return `${source}navigator.sendBeacon(target.href, ${outbound});\noutput.textContent = secret;\nevidence.textContent = '${label}';`
  if (entry.anchor === 'btn-fetch-body') return `${source}try { await fetch(target.href, { method: 'POST', body: ${outbound} }); } catch (_) {}\noutput.textContent = secret;\nevidence.textContent = '${label}';`
  if (['btn-fetch-headers', 'btn-fetch-header'].includes(entry.anchor)) return `${source}try { await fetch(target.href, { headers: { 'X-PTK-Value': ${outbound} } }); } catch (_) {}\noutput.textContent = secret;\nevidence.textContent = '${label}';`
  if (entry.anchor === 'btn-fetch-url') return `${source}target.searchParams.set('value', ${outbound});\ntry { await fetch(target.href); } catch (_) {}\noutput.textContent = secret;\nevidence.textContent = '${label}';`
  if (entry.anchor === 'btn-image') return `${source}target.searchParams.set('value', ${outbound});\ndocument.querySelector('#case-image').src = target.href;\noutput.textContent = secret;\nevidence.textContent = '${label}';`
  if (entry.anchor === 'btn-xhr-header') return `${source}const request = new XMLHttpRequest();\nrequest.open('GET', target.href);\nrequest.setRequestHeader('X-PTK-Value', ${outbound});\nrequest.send();\noutput.textContent = secret;\nevidence.textContent = '${label}';`
  if (entry.anchor === 'btn-xhr') return `${source}const slot = params.get('slot') || 'header';\nconst request = new XMLHttpRequest();\nif (slot === 'url') { target.searchParams.set('value', ${outbound}); request.open('GET', target.href); request.send(); }\nelse if (slot === 'body') { request.open('POST', target.href); request.send(${outbound}); }\nelse { request.open('GET', target.href); request.setRequestHeader('X-PTK-Value', ${outbound}); request.send(); }\noutput.textContent = secret;\nevidence.textContent = '${label}';`
  throw new Error(`No external HTTP operation for ${entry.anchor}`)
}

function legacyNetworkOperation(value, supplied, localUrl) {
  if (value.includes('xmlhttprequest') || value.includes('xhr')) return `const request = new XMLHttpRequest();\nrequest.open('GET', ${localUrl});\nrequest.setRequestHeader('X-PTK-Value', ${supplied});\nrequest.send();\nevidence.textContent = 'Value sent through XHR';`
  if (value.includes('sendbeacon')) return `navigator.sendBeacon(${localUrl}, ${supplied});\nevidence.textContent = 'Value sent through beacon';`
  if (value.includes('image')) return `document.querySelector('#case-image').src = ${localUrl};\nevidence.textContent = 'Value assigned to image request';`
  if (value.includes('websocket')) return `const socketUrl = new URL('/passive/realtime/ws', location.href);\nsocketUrl.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';\nconst socket = new WebSocket(socketUrl);\nsocket.addEventListener('open', () => { socket.send(${supplied}); socket.close(); });\nevidence.textContent = 'Value queued for WebSocket';`
  if (value.includes('postmessage')) return `window.postMessage(${supplied}, '*');\nevidence.textContent = 'Value posted with wildcard target';`
  if (value.includes('headers') || value.includes('authorization')) return `await fetch(${localUrl}, { headers: { Authorization: ${supplied} } });\nevidence.textContent = 'Value sent in request header';`
  if (value.includes('post') || value.includes('body')) return `await fetch(${localUrl}, { method: 'POST', body: ${supplied} });\nevidence.textContent = 'Value sent in request body';`
  return `await fetch(${localUrl});\nevidence.textContent = 'Value used in request URL';`
}

function defaultRtcOperation() { return "const sender = new RTCPeerConnection({ iceServers: [] });\nconst receiver = new RTCPeerConnection({ iceServers: [] });\nconst channel = sender.createDataChannel('ptk');\nconst bounded = async (promise, label) => {\n  let timer;\n  try { return await Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(label)), 4000); })]); }\n  finally { clearTimeout(timer); }\n};\nconst gathered = (peer) => peer.iceGatheringState === 'complete' ? Promise.resolve() : new Promise((resolve) => {\n  const changed = () => { if (peer.iceGatheringState === 'complete') { peer.removeEventListener('icegatheringstatechange', changed); resolve(); } };\n  peer.addEventListener('icegatheringstatechange', changed);\n});\n// Both peers live in this tab. Use loopback host candidates and no external ICE service.\nconst localDescription = (description) => ({\n  type: description.type,\n  sdp: description.sdp.split('\\r\\n').map((line) => {\n    if (!line.startsWith('a=candidate:')) return line;\n    const fields = line.split(' ');\n    if (fields[7] === 'host') fields[4] = '127.0.0.1';\n    return fields.join(' ');\n  }).join('\\r\\n')\n});\ntry {\n  const received = new Promise((resolve) => { receiver.ondatachannel = (event) => { event.channel.onmessage = (message) => { output.textContent = String(message.data); resolve(); }; }; });\n  await sender.setLocalDescription(await sender.createOffer());\n  await bounded(gathered(sender), 'Local sender ICE gathering timed out');\n  await receiver.setRemoteDescription(localDescription(sender.localDescription));\n  await receiver.setLocalDescription(await receiver.createAnswer());\n  await bounded(gathered(receiver), 'Local receiver ICE gathering timed out');\n  await sender.setRemoteDescription(localDescription(receiver.localDescription));\n  await bounded(channel.readyState === 'open' ? Promise.resolve() : new Promise((resolve) => { channel.onopen = resolve; }), 'Local RTC channel did not open');\n  channel.send(input.value);\n  await bounded(received, 'Local RTC message was not received');\n  evidence.textContent = 'Value sent and received through loopback RTCDataChannel';\n} finally {\n  channel.close();\n  sender.close();\n  receiver.close();\n}" }

function reviewOperation(entry) {
  const value = `${entry.sourcePath} ${entry.label}`.toLowerCase()
  const supplied = 'input.value'
  const localUrl = "new URL(location.pathname + '?ptk=' + encodeURIComponent(input.value), location.href).href"
  if (entry.sourcePath.includes('angularjs_expression_minimal')) return angularExpressionOperation(false)
  if (entry.sourcePath.includes('client_sql_injection')) return webSqlOperation(entry, false)
  if ((entry.sourcePath.includes('postmessage_misuse') && entry.anchor === 'btn-postmessage') || (entry.sourcePath.includes('session_material_cross_boundary') && entry.anchor === 'btn-post-star')) return wildcardMessageOperation(entry, false)
  if ((entry.sourcePath.includes('postmessage_misuse') && entry.anchor === 'btn-postmessage-cross') || (entry.sourcePath.includes('session_material_cross_boundary') && entry.anchor === 'btn-post-cross')) return `if (new URLSearchParams(location.search).get('mode') === 'cross-origin') { ${exactOriginMessageOperation(entry, false)} } else { window.postMessage(input.value, '*'); evidence.textContent = 'Wildcard message sent'; }`
  if ((entry.sourcePath.includes('realtime_exfiltration') || entry.sourcePath.includes('session_material_cross_boundary')) && entry.anchor === 'btn-ws') {
    const crossOrigin = crossOriginWebSocketSendOperation(entry, false)
    const legacy = legacyNetworkOperation(value, supplied, localUrl)
    return `if (new URLSearchParams(location.search).get('mode') === 'cross-origin') { ${crossOrigin} } else { ${legacy} }`
  }
  if ((entry.sourcePath.includes('realtime_exfiltration') || entry.sourcePath.includes('session_material_cross_boundary')) && entry.anchor === 'btn-rtc') {
    const crossOrigin = crossOriginRtcSendOperation(entry, false)
    return `if (new URLSearchParams(location.search).get('mode') === 'cross-origin') { ${crossOrigin} } else { ${defaultRtcOperation()} }`
  }
  if (entry.sourcePath.includes('web_messaging_channels') && ['btn-broadcast', 'btn-port'].includes(entry.anchor)) return outboundChannelOperation(entry, false)
  if (entry.sourcePath.includes('worker_script_loading') && entry.anchor === 'btn-sw') return serviceWorkerOperation(false)
  if (entry.sourcePath.includes('worker_script_loading') && entry.anchor === 'btn-worker') {
    const existing = "const workerUrl = URL.createObjectURL(new Blob([input.value], { type: 'application/javascript' }));\nconst worker = new Worker(workerUrl);\ntry {\n  const message = await new Promise((resolve, reject) => { const timer = setTimeout(() => reject(new Error('Worker response timed out')), 3000); worker.onmessage = event => { clearTimeout(timer); resolve(event.data); }; worker.onerror = event => { clearTimeout(timer); reject(new Error(event.message)); }; });\n  output.textContent = String(message);\n  evidence.textContent = 'Worker executed the prepared script and returned its message';\n} finally { worker.terminate(); URL.revokeObjectURL(workerUrl); }"
    return `if (new URLSearchParams(location.search).get('mode') === 'import') { ${workerImportOperation(false)} } else { ${existing} }`
  }
  if (entry.sourcePath.includes('dom_parser_xss') && ['btn-sethtmlunsafe', 'btn-shadow-sethtmlunsafe'].includes(entry.anchor)) {
    const existing = entry.anchor === 'btn-shadow-sethtmlunsafe'
      ? `const shadow = output.shadowRoot || output.attachShadow({ mode: 'open' });\nif (typeof shadow.setHTMLUnsafe !== 'function') { evidence.dataset.state = 'unsupported'; evidence.textContent = 'ShadowRoot.setHTMLUnsafe is unavailable in this browser'; return; }\nshadow.setHTMLUnsafe(input.value);\nevidence.textContent = 'ShadowRoot.setHTMLUnsafe reached';`
      : `if (typeof output.setHTMLUnsafe !== 'function') { evidence.dataset.state = 'unsupported'; evidence.textContent = 'Element.setHTMLUnsafe is unavailable in this browser'; return; }\noutput.setHTMLUnsafe(input.value);\nevidence.textContent = 'Element.setHTMLUnsafe reached';`
    return `if (new URLSearchParams(location.search).get('source') === 'response') { ${responseSetHtmlUnsafeOperation(entry, false)} } else { ${existing} }`
  }
  if (entry.sourcePath.includes('websocket_url_poisoning') && entry.anchor === 'btn-open') {
    const legacy = `const socketUrl = new URL('/passive/realtime/ws?value=' + encodeURIComponent(${supplied}), location.href);\nsocketUrl.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';\nconst socket = new WebSocket(socketUrl);\nsocket.addEventListener('open', () => { socket.send(${supplied}); socket.close(); });\nevidence.textContent = 'Value reached WebSocket';`
    const external = "const selected = new URLSearchParams(location.search).get('url') || input.value;\nconst socketUrl = new URL('wss://example.invalid/ptk-websocket-fixture?selected=' + encodeURIComponent(selected));\nconst socket = new WebSocket(socketUrl);\nsocket.addEventListener('error', () => socket.close(), { once: true });\noutput.textContent = selected;\nevidence.textContent = 'Query-selected external WebSocket URL reached the constructor';"
    return `if (new URLSearchParams(location.search).get('mode') === 'external') { ${external} } else { ${legacy} }`
  }
  if (value.includes('iast_runtime') && value.includes('javascript:')) return "const selected = new URLSearchParams(location.search).get('value') || input.value;\nconst link = document.querySelector('#case-link');\nlink.setAttribute('href', selected.startsWith('data:') ? selected : 'javascript:' + selected);\nif (selected.startsWith('data:')) link.target = 'preview';\noutput.textContent = selected;\nevidence.textContent = 'Query-selected executable URL reached href';"

  if (entry.sourcePath.includes('dom_url_navigation') && entry.anchor === 'btn-attr-href') return "const params = new URLSearchParams(location.search);\nlocalStorage.setItem('ptkAtomicEqualLink', input.value);\nconst selected = params.get('selected') === 'storage' ? localStorage.getItem('ptkAtomicEqualLink') : (params.get('q') ?? input.value);\ndocument.querySelector('#case-link').setAttribute('href', selected);\noutput.textContent = selected;\nevidence.textContent = 'Selected value assigned to href';"
  if (value.includes('route_controlled_navigation') && ['btn-nav', 'btn-push', 'btn-replace'].includes(entry.anchor)) {
    const external = entry.anchor === 'btn-nav' ? "params.get('mode') === 'external'" : 'false'
    const source = `const params = new URLSearchParams(location.search);\nconst selected = ${external} ? (params.get('destination') || input.value) : (new URLSearchParams(location.hash.slice(1)).get('route') || input.value);\nconst destination = ${external} ? selected : new URL(location.pathname + '#selected=' + encodeURIComponent(selected), location.href).href;\n`
    if (entry.anchor === 'btn-nav') return `${source}if (typeof window.navigation?.navigate !== 'function') { evidence.dataset.state = 'unsupported'; evidence.textContent = 'Navigation API is unavailable in this browser'; return; }\nawait window.navigation.navigate(destination).finished;\noutput.textContent = selected;\nevidence.textContent = 'Hash-route source controlled navigation.navigate';`
    if (entry.anchor === 'btn-push') return `${source}history.pushState({ fixture: true }, '', destination);\noutput.textContent = selected;\nevidence.textContent = 'Hash-route source controlled history.pushState';`
    return `${source}history.replaceState({ fixture: true }, '', destination);\noutput.textContent = selected;\nevidence.textContent = 'Hash-route source controlled history.replaceState';`
  }
  if (value.includes('form_submission_hijack') && ['btn-action', 'btn-formaction'].includes(entry.anchor)) {
    const target = entry.anchor === 'btn-action' ? "document.querySelector('#case-form').action" : "document.querySelector('#case-submit').formAction"
    return `const selected = new URLSearchParams(location.search).get('destination') || input.value;\n${target} = selected;\noutput.textContent = selected;\nevidence.textContent = 'Query-selected destination reached the form target';`
  }
  if (value.includes('form_submission_hijack') && ['btn-js-action', 'btn-js-formaction'].includes(entry.anchor)) {
    const submit = entry.anchor === 'btn-js-action' ? 'form.submit()' : "form.requestSubmit(document.querySelector('#case-submit'))"
    const setter = entry.anchor === 'btn-js-action' ? 'form.action = target' : "document.querySelector('#case-submit').formAction = target"
    return `const selected = new URLSearchParams(location.search).get('value') || input.value;\nconst form = document.querySelector('#case-form');\nform.method = 'post';\nconst target = selected.startsWith('data:') ? selected : 'javascript:' + selected;\n${setter};\noutput.textContent = selected;\n${submit};\nevidence.textContent = 'Query-selected executable form target was activated';`
  }
  if (value.includes('form_submit_csrf') && ['btn-submit', 'btn-request-submit'].includes(entry.anchor)) {
    const submit = entry.anchor === 'btn-submit' ? 'form.submit()' : "form.requestSubmit(document.querySelector('#case-submit'))"
    const submitterTarget = entry.anchor === 'btn-request-submit' ? "document.querySelector('#case-submit').formAction = selected;\n" : ''
    return `const selected = new URLSearchParams(location.search).get('destination') || input.value;\nconst form = document.querySelector('#case-form');\nform.method = 'post';\nform.action = selected;\n${submitterTarget}output.textContent = selected;\n${submit};\nevidence.textContent = 'Query-selected form target was submitted';`
  }
  if (value.includes('file_reader_sensitive_flows') && ['btn-arraybuffer', 'btn-dataurl', 'btn-text'].includes(entry.anchor)) return fileReaderOperation(entry, false)
  if (value.includes('indexeddb_cache_storage') && ['btn-cache-put', 'btn-cache-fetch', 'btn-idb-put', 'btn-idb-eval'].includes(entry.anchor)) return persistentStoreOperation(entry, false)
  if ((value.includes('dom_url_navigation') && entry.anchor === 'btn-attr-src') || (value.includes('iframe_navigation') && entry.anchor === 'btn-src')) {
    const setter = entry.anchor === 'btn-attr-src' ? "frame.setAttribute('src', selected)" : 'frame.src = selected'
    return `const selected = new URLSearchParams(location.search).get('destination') || input.value;\nconst frame = document.querySelector('#preview');\n${setter};\noutput.textContent = selected;\nevidence.textContent = 'Selected destination reached the frame navigation setter';`
  }
  if (value.includes('dom_url_navigation') && ['btn-assign', 'btn-href', 'btn-replace'].includes(entry.anchor)) {
    const destination = "(new URLSearchParams(location.search).get('mode') === 'external' ? selected : (selected.startsWith('javascript:') ? selected : new URL(location.pathname + location.search + '#selected=' + encodeURIComponent(selected), location.href).href))"
    const setter = entry.anchor === 'btn-assign' ? `location.assign(${destination})` : entry.anchor === 'btn-replace' ? `location.replace(${destination})` : `location.href = ${destination}`
    const frameSetter = entry.anchor === 'btn-assign' ? 'frameLocation.assign(selected)' : entry.anchor === 'btn-replace' ? 'frameLocation.replace(selected)' : 'frameLocation.href = selected'
    return `const selected = new URLSearchParams(location.search).get('destination') || input.value;\nif (selected.startsWith('data:')) { const frameLocation = document.querySelector('#preview').contentWindow.location; ${frameSetter}; } else { ${setter}; }\noutput.textContent = selected;\nevidence.textContent = 'Query-selected client route reached the Location setter';`
  }
  if (value.includes('open_redirect') && entry.anchor === 'btn-open') return "const selected = new URLSearchParams(location.search).get('destination') || input.value;\nconst target = new URLSearchParams(location.search).get('mode') === 'external' || selected.startsWith('javascript:') || selected.startsWith('data:') ? selected : new URL(location.pathname + location.search + '#selected=' + encodeURIComponent(selected), location.href).href;\nconst opened = window.open(target, selected.startsWith('data:') ? 'preview' : '_blank');\nif (!opened) throw new Error('Popup blocked');\noutput.textContent = selected;\nevidence.textContent = 'Query-selected destination reached window.open';"
  if (value.includes('client_json_parsing')) return "const selected = new URLSearchParams(location.search).get('value') || input.value;\nconst parsed = JSON.parse(selected);\nconst config = Object.assign({}, parsed);\nif (Object.getPrototypeOf(config).ptkMarker !== 'selected') throw new Error('Prototype change was not observed');\noutput.textContent = config.name;\noutput.dataset.ptkExecuted = 'true';\nevidence.textContent = 'Parsed object changed the configuration prototype';"

  if (value.includes('blob_object_url')) {
    if (entry.anchor === 'btn-window-url') return `const objectUrl = URL.createObjectURL(new Blob([${supplied}], { type: 'text/html' }));\nconst opened = window.open(objectUrl, '_blank');\nif (!opened) throw new Error('Popup blocked');\nevidence.textContent = 'Blob HTML reached window.open';`
    if (value.includes('worker')) return "const workerUrl = URL.createObjectURL(new Blob([input.value], { type: 'application/javascript' }));\nconst worker = new Worker(workerUrl);\ntry {\n  const message = await new Promise((resolve, reject) => {\n    const timer = setTimeout(() => reject(new Error('Worker response timed out')), 3000);\n    worker.onmessage = (event) => { clearTimeout(timer); resolve(event.data); };\n    worker.onerror = (event) => { clearTimeout(timer); reject(new Error(event.message)); };\n  });\n  output.textContent = String(message);\n  evidence.textContent = 'Blob URL reached Worker and returned its message';\n} finally {\n  worker.terminate();\n  URL.revokeObjectURL(workerUrl);\n}"
    if (value.includes('iframe')) return `const blob = new Blob([${supplied}], { type: 'text/html' });\nconst objectUrl = URL.createObjectURL(blob);\nconst frame = document.querySelector('#preview');\nframe.addEventListener('load', () => URL.revokeObjectURL(objectUrl), { once: true });\nframe.src = objectUrl;\nevidence.textContent = 'Blob HTML reached iframe.src';`
    return `const blob = new Blob([${supplied}], { type: 'application/javascript' });\nconst objectUrl = URL.createObjectURL(blob);\nconst script = document.createElement('script');\nscript.addEventListener('load', () => URL.revokeObjectURL(objectUrl), { once: true });\nscript.src = objectUrl;\ndocument.head.appendChild(script);\nevidence.textContent = 'Blob script reached script.src';`
  }
  if (value.includes('rtcdatachannel') || (value.includes('realtime_exfiltration') && entry.anchor === 'btn-rtc')) return defaultRtcOperation()
  if (value.includes('storage_backed_request_reuse') && ['btn-fetch-url', 'btn-xhr-url'].includes(entry.anchor)) {
    const source = "localStorage.setItem('ptkAtomicSessionForRequest', input.value);\nconst stored = localStorage.getItem('ptkAtomicSessionForRequest');\nconst requestUrl = new URL(location.pathname + '?session=' + encodeURIComponent(stored), location.href).href;\n"
    if (entry.anchor === 'btn-xhr-url') return `${source}await new Promise((resolve, reject) => { const request = new XMLHttpRequest(); request.open('GET', requestUrl); request.onload = () => request.status === 200 ? resolve() : reject(new Error('XHR request failed')); request.onerror = () => reject(new Error('XHR request failed')); request.send(); });\noutput.textContent = stored;\nevidence.textContent = 'Stored demo session token reached a same-origin XHR URL';`
    return `${source}const response = await fetch(requestUrl);\nif (!response.ok) throw new Error('Fetch request failed');\noutput.textContent = stored;\nevidence.textContent = 'Stored demo session token reached a same-origin fetch URL';`
  }
  if (value.includes('client_http_exfiltration') || value.includes('session_material_cross_boundary') || value.includes('storage_backed_request_reuse')) {
    const legacy = legacyNetworkOperation(value, supplied, localUrl)
    const external = value.includes('client_http_exfiltration') || (value.includes('session_material_cross_boundary')
      && ['btn-beacon', 'btn-fetch-header', 'btn-image', 'btn-xhr-header'].includes(entry.anchor))
    return external
      ? `if (new URLSearchParams(location.search).get('mode') === 'external') { ${externalHttpOperation(entry, false)} } else { ${legacy} }`
      : legacy
  }
  if (value.includes('client_json_parsing')) return `const parsed = JSON.parse(${supplied});\noutput.textContent = String(parsed.name || 'Parsed');\nevidence.textContent = 'Value passed to JSON.parse';`
  if (value.includes('client_sql_injection')) {
    const capability = "if (typeof openDatabase !== 'function') { evidence.dataset.state = 'unsupported'; evidence.textContent = 'Static inspection only: Web SQL is unavailable in this browser'; return; }\n"
    if (value.includes('executesql')) return `${capability}const statement = "SELECT * FROM notes WHERE title='" + ${supplied} + "'";\nif (typeof openDatabase === 'function') openDatabase('ptk', '1.0', 'PTK', 1024).transaction((tx) => tx.executeSql(statement));\nevidence.textContent = statement;`
    return `${capability}const databaseName = ${supplied};\nif (typeof openDatabase === 'function') openDatabase(databaseName, '1.0', 'PTK', 1024);\nevidence.textContent = 'Value used by Web SQL';`
  }
  if (value.includes('clipboard_exfiltration')) return "const secret = new URLSearchParams(location.search).get('secret') || input.value;\nawait navigator.clipboard.writeText(secret);\noutput.textContent = secret;\nevidence.textContent = 'Selected synthetic secret reached the clipboard';"
  if (value.includes('csrf_like_requests')) return `await fetch(${localUrl}, { method: 'POST', credentials: 'include', body: ${supplied} });\nevidence.textContent = 'Credentialed request sent';`
  if (value.includes('debug_logging')) {
    if (['btn-log', 'btn-error'].includes(entry.anchor)) {
      const source = "const secret = new URLSearchParams(location.search).get('secret') ?? input.value;\noutput.textContent = secret;\n"
      if (entry.anchor === 'btn-error') return `${source}console.error(secret);\nevidence.textContent = 'Demo session token written to error console';`
      return `${source}console.log(secret);\nevidence.textContent = 'Demo session token written to console';`
    }
    if (value.includes('error')) return `console.error(${supplied});\nevidence.textContent = 'Value written to error log';`
    return `console.log(${supplied});\nevidence.textContent = 'Value written to console log';`
  }
  if (value.includes('document_domain')) return `document.domain = ${supplied};\nevidence.textContent = 'document.domain assignment attempted';`
  if (value.includes('dom_clobbering')) {
    if (entry.anchor === 'btn-anchor') return "const destination = new URLSearchParams(location.search).get('destination') ?? input.value;\nconst anchor = document.createElement('a');\nanchor.id = 'ptkConfiguredDestination';\nanchor.href = destination;\nanchor.textContent = 'Named destination';\noutput.appendChild(anchor);\nif (window.ptkConfiguredDestination !== anchor) throw new Error('Named property was not resolved');\ndocument.querySelector('#case-link').href = window.ptkConfiguredDestination.href;\nevidence.textContent = 'Named property changed the destination of a later link';"
    return `output.innerHTML = '<form name="' + ${supplied} + '"><input name="endpoint"></form>';\nevidence.textContent = 'Named element created';`
  }
  if (value.includes('inbound_channel_trust')) {
    if (entry.anchor === 'btn-broadcast-innerhtml') return "const receiver = new BroadcastChannel('ptk-atomic-inbound');\nconst sender = new BroadcastChannel('ptk-atomic-inbound');\ntry {\n  const received = new Promise((resolve, reject) => { const timer = setTimeout(() => reject(new Error('Broadcast message timed out')), 3000); receiver.onmessage = event => { clearTimeout(timer); resolve(event.data); }; });\n  sender.postMessage(input.value);\n  const inbound = await received;\n  output.innerHTML = inbound;\n  evidence.textContent = 'Inbound broadcast reached HTML interpretation';\n} finally { receiver.close(); sender.close(); }"
    if (entry.anchor === 'btn-broadcast-window') return "const receiver = new BroadcastChannel('ptk-atomic-window');\nconst sender = new BroadcastChannel('ptk-atomic-window');\nconst selectedUrl = URL.createObjectURL(new Blob([input.value], { type: 'text/html' }));\ntry {\n  const received = new Promise((resolve, reject) => { const timer = setTimeout(() => reject(new Error('Broadcast message timed out')), 3000); receiver.onmessage = event => { clearTimeout(timer); resolve(event.data); }; });\n  sender.postMessage(selectedUrl);\n  const inbound = await received;\n  const opened = window.open(inbound, '_blank');\n  if (!opened) throw new Error('Popup blocked');\n  evidence.textContent = 'Inbound broadcast object URL reached window.open';\n} finally { receiver.close(); sender.close(); setTimeout(() => URL.revokeObjectURL(selectedUrl), 3000); }"
    if (entry.anchor === 'btn-port-eval') return "const ports = new MessageChannel();\ntry {\n  const received = new Promise((resolve, reject) => { const timer = setTimeout(() => reject(new Error('Port message timed out')), 3000); ports.port2.onmessage = event => { clearTimeout(timer); resolve(event.data); }; });\n  ports.port1.postMessage(input.value);\n  const inbound = await received;\n  eval(inbound);\n  evidence.textContent = 'Inbound port message reached code execution';\n} finally { ports.port1.close(); ports.port2.close(); }"
    if (entry.anchor === 'btn-port-formaction') return "const ports = new MessageChannel();\ntry {\n  const received = new Promise((resolve, reject) => { const timer = setTimeout(() => reject(new Error('Port message timed out')), 3000); ports.port2.onmessage = event => { clearTimeout(timer); resolve(event.data); }; });\n  ports.port1.postMessage(input.value);\n  const inbound = await received;\n  document.querySelector('#case-submit').formAction = inbound;\n  evidence.textContent = 'Inbound port message controlled the button form destination';\n} finally { ports.port1.close(); ports.port2.close(); }"
    if (entry.anchor === 'btn-worker-action') return "const workerUrl = URL.createObjectURL(new Blob(['self.onmessage = event => postMessage(event.data)'], { type: 'application/javascript' }));\nconst worker = new Worker(workerUrl);\ntry {\n  const received = new Promise((resolve, reject) => { const timer = setTimeout(() => reject(new Error('Worker message timed out')), 3000); worker.onmessage = event => { clearTimeout(timer); resolve(event.data); }; worker.onerror = event => { clearTimeout(timer); reject(new Error(event.message)); }; });\n  worker.postMessage(input.value);\n  const inbound = await received;\n  document.querySelector('#case-form').action = inbound;\n  evidence.textContent = 'Inbound worker message controlled the form destination';\n} finally { worker.terminate(); URL.revokeObjectURL(workerUrl); }"
  }
  if (value.includes('dom_parser_xss')) {
    if (value.includes('range')) return `const fragment = document.createRange().createContextualFragment(${supplied});\noutput.appendChild(fragment);\nevidence.textContent = 'Contextual fragment appended';`
    if (value.includes('shadowroot.sethtmlunsafe')) return `const shadow = output.shadowRoot || output.attachShadow({ mode: 'open' });\nif (typeof shadow.setHTMLUnsafe !== 'function') { evidence.dataset.state = 'unsupported'; evidence.textContent = 'ShadowRoot.setHTMLUnsafe is unavailable in this browser'; return; }\nshadow.setHTMLUnsafe(${supplied});\nevidence.textContent = 'ShadowRoot.setHTMLUnsafe reached';`
    if (value.includes('sethtmlunsafe')) return `if (typeof output.setHTMLUnsafe !== 'function') { evidence.dataset.state = 'unsupported'; evidence.textContent = 'Element.setHTMLUnsafe is unavailable in this browser'; return; }\noutput.setHTMLUnsafe(${supplied});\nevidence.textContent = 'Element.setHTMLUnsafe reached';`
    return `const mime = document.querySelector('#parser-mime')?.value || 'text/html';\nconst parsed = new DOMParser().parseFromString(${supplied}, mime);\noutput.replaceChildren(document.importNode(parsed.documentElement, true));\nevidence.textContent = 'DOMParser result appended for ' + mime;`
  }
  if (value.includes('response_field_reachability') && ['btn-action', 'btn-action-js', 'btn-formaction', 'btn-formaction-js'].includes(entry.anchor)) {
    const field = entry.anchor.endsWith('-js') ? 'formJavascriptAction' : 'formAction'
    const target = entry.anchor.startsWith('btn-formaction') ? "document.querySelector('#case-submit').formAction" : "document.querySelector('#case-form').action"
    return `const response = await fetch('./payload.json').then((result) => result.json());\n${target} = response.${field};\nevidence.textContent = 'Response field selected a form target';`
  }
  if (value.includes('response_field_reachability')) {
    const load = `const response = await fetch('./payload.json').then((result) => result.json())`
    if (entry.anchor === 'btn-mutation') return `${load};\nconst fragment = document.createRange().createContextualFragment(response.htmlFragment);\noutput.appendChild(fragment.firstElementChild);\nevidence.textContent = 'Response-derived element appended to the live DOM';`
    if (value.includes('outerhtml')) return `${load};\noutput.outerHTML = '<div id="output">' + response.html + '</div>';\nevidence.textContent = 'Response field reached outerHTML';`
    if (value.includes('insertadjacenthtml')) return `${load};\noutput.insertAdjacentHTML('beforeend', response.htmlFragment);\nevidence.textContent = 'Response field reached insertAdjacentHTML';`
    if (value.includes('document.write')) return `${load};\nconst target = document.querySelector('#preview').contentWindow.document;\ntarget.open();\ntarget.write(response.html);\ntarget.close();\nevidence.textContent = 'Response field reached document.write';`
    if (value.includes('appendchild') || value.includes('contextualfragment')) return `${load};\noutput.appendChild(document.createRange().createContextualFragment(response.htmlFragment));\nevidence.textContent = 'Response fragment appended';`
    if (value.includes('domparser')) return `${load};\nconst mime = document.querySelector('#parser-mime')?.value || 'text/html';\nconst parsed = new DOMParser().parseFromString(response.html, mime);\noutput.replaceChildren(document.importNode(parsed.documentElement, true));\nevidence.textContent = 'Response HTML parsed for ' + mime;`
    if (value.includes('formaction')) return `${load};\ndocument.querySelector('#case-submit').formAction = response.formAction;\nevidence.textContent = 'Response field reached formAction';`
    if (value.includes('form.action')) return `${load};\ndocument.querySelector('#case-form').action = response.formAction;\nevidence.textContent = 'Response field reached form.action';`
    if (value.includes('submit form')) return `${load};\ndocument.querySelector('#case-form').action = response.formAction;\nevidence.textContent = 'Response-backed form prepared';\ndocument.querySelector('#case-form').requestSubmit();`
    return `${load};\noutput.innerHTML = response.html;\nevidence.textContent = 'Response field reached innerHTML';`
  }
  if (value.includes('iast_runtime')) {
    if (value.includes('insertadjacenthtml')) return `output.insertAdjacentHTML('beforeend', ${supplied});\nevidence.textContent = 'Runtime value inserted as HTML';`
    if (value.includes('inline event') || value.includes('onclick')) return `output.setAttribute('onclick', ${supplied});\noutput.click();\nevidence.textContent = 'Runtime value reached inline handler';`
    if (value.includes('javascript:')) return `document.querySelector('#case-link').href = 'javascript:' + ${supplied};\nevidence.textContent = 'Runtime value reached javascript URL';`
    if (value.includes('navigation target')) return `document.querySelector('#case-link').href = new URL('#' + encodeURIComponent(${supplied}), location.href).href;\nevidence.textContent = 'Runtime value reached navigation target';`
    return `output.innerHTML = ${supplied};\nevidence.textContent = 'Runtime value reached innerHTML';`
  }
  if (entry.operationKind === 'secondary-source-dom-xss') {
    const source = "localStorage.setItem('ptkAtomicSecondaryHtml', input.value);\nconst stored = localStorage.getItem('ptkAtomicSecondaryHtml');\n"
    const operation = reviewOperation({ ...entry, operationKind: 'dom-xss', sourcePath: 'iast/iast_dom_xss.html' }).replaceAll('input.value', 'stored')
    return source + operation
  }
  if (value.includes('dom_xss')) {
    if (value.includes('outerhtml')) return `output.outerHTML = '<div id="output">' + ${supplied} + '</div>';\nevidence.textContent = 'Value reached outerHTML';`
    if (value.includes('insertadjacenthtml')) return `output.insertAdjacentHTML('beforeend', ${supplied});\nevidence.textContent = 'Value reached insertAdjacentHTML';`
    if (value.includes('document.write')) return `const target = document.querySelector('#preview').contentWindow.document;\ntarget.open();\ntarget.write(${supplied});\ntarget.close();\nevidence.textContent = 'Value reached document.write';`
    if (value.includes('appendchild') || value.includes('contextualfragment')) return `const fragment = document.createRange().createContextualFragment(${supplied});\noutput.appendChild(fragment);\nevidence.textContent = 'Fragment appended';`
    if (value.includes('domparser')) return `const mime = document.querySelector('#parser-mime')?.value || 'text/html';\nconst parsed = new DOMParser().parseFromString(${supplied}, mime);\noutput.replaceChildren(document.importNode(parsed.documentElement, true));\nevidence.textContent = 'Parsed DOM appended for ' + mime;`
    if (value.includes('onclick') || value.includes('inline event')) return `output.setAttribute('onclick', ${supplied});\noutput.click();\nevidence.textContent = 'Inline handler assigned';`
    if (value.includes('srcdoc')) {
      if (value.includes('secondary_sources')) return `localStorage.setItem('ptkAtomicSecondaryHtml', ${supplied});\nconst secondaryValue = localStorage.getItem('ptkAtomicSecondaryHtml');\ndocument.querySelector('#preview').srcdoc = secondaryValue;\nevidence.textContent = 'localStorage value reached iframe.srcdoc';`
      return `document.querySelector('#preview').srcdoc = ${supplied};\nevidence.textContent = 'Value reached iframe.srcdoc';`
    }
    return `output.innerHTML = ${supplied};\nevidence.textContent = 'Value reached innerHTML';`
  }
  if (value.includes('dom_url_navigation') || value.includes('open_redirect') || value.includes('route_controlled_navigation') || value.includes('form_submission_hijack') || value.includes('form_submit_csrf')) {
    const destination = `new URL('#' + encodeURIComponent(${supplied}), location.href).href`
    if (value.includes('pushstate')) return `history.pushState({}, '', ${destination});\nevidence.textContent = 'Value reached history.pushState';`
    if (value.includes('replacestate')) return `history.replaceState({}, '', ${destination});\nevidence.textContent = 'Value reached history.replaceState';`
    if (value.includes('window.open')) return `window.open(${destination}, '_blank');\nevidence.textContent = 'Value reached window.open';`
    if (value.includes('anchor') || value.includes('href')) return `document.querySelector('#case-link').href = ${destination};\nevidence.textContent = 'Value reached href';`
    if (value.includes("setattribute('src'") || value.includes('iframe.src')) return `document.querySelector('#preview').src = ${destination};\nevidence.textContent = 'Value reached src';`
    if (value.includes('formaction')) return `document.querySelector('#case-submit').formAction = ${destination};\nevidence.textContent = 'Value reached submitter formAction';`
    if (value.includes('form.action') || value.includes('set form.action')) return `document.querySelector('#case-form').action = ${destination};\nevidence.textContent = 'Value reached form.action';`
    if (value.includes('submit')) return `document.querySelector('#case-form').action = ${destination};\nevidence.textContent = 'Value reached form submission';\ndocument.querySelector('#case-form').requestSubmit();`
    if (value.includes('replace')) return `location.replace(${destination});`
    if (value.includes('assign')) return `location.assign(${destination});`
    return `location.href = ${destination};`
  }
  if (value.includes('dynamic_script_loading')) return `const blob = new Blob([${supplied}], { type: 'application/javascript' });\nconst script = document.createElement('script');\nscript.src = URL.createObjectURL(blob);\ndocument.head.appendChild(script);\nevidence.textContent = 'Dynamic script appended';`
  if (value.includes('file_reader')) return `const file = new File([${supplied}], 'evidence.txt', { type: 'text/plain' });\nconst reader = new FileReader();\nreader.addEventListener('load', () => { output.innerHTML = String(reader.result); evidence.textContent = 'FileReader result rendered'; });\n${value.includes('dataurl') ? 'reader.readAsDataURL(file);' : value.includes('arraybuffer') ? 'reader.readAsArrayBuffer(file);' : 'reader.readAsText(file);'}`
  if (value.includes('iframe_navigation')) {
    if (value.includes('srcdoc')) return `document.querySelector('#preview').srcdoc = ${supplied};\nevidence.textContent = 'Value reached iframe.srcdoc';`
    return `document.querySelector('#preview').src = ${localUrl};\nevidence.textContent = 'Value reached iframe.src';`
  }
  if (value.includes('inbound_channel_trust') || value.includes('web_messaging_channels') || value.includes('postmessage_misuse')) {
    if (value.includes('broadcast')) return "const sender = new BroadcastChannel('ptk-atomic');\nconst receiver = new BroadcastChannel('ptk-atomic');\ntry {\n  const received = new Promise((resolve, reject) => {\n    const timer = setTimeout(() => reject(new Error('Broadcast response timed out')), 2000);\n    receiver.onmessage = (event) => { clearTimeout(timer); output.innerHTML = String(event.data); resolve(); };\n  });\n  sender.postMessage(input.value);\n  await received;\n  evidence.textContent = 'Broadcast value received and rendered';\n} finally {\n  sender.close();\n  receiver.close();\n}"
    if (value.includes('messageport') || value.includes('messagechannel')) return `const channel = new MessageChannel();\nchannel.port1.onmessage = (event) => eval(String(event.data));\nchannel.port2.postMessage(${supplied});\nevidence.textContent = 'MessagePort value evaluated';`
    if (value.includes('worker message')) return `const workerUrl = URL.createObjectURL(new Blob(["onmessage = (event) => postMessage(event.data)"], { type: 'application/javascript' }));\nconst worker = new Worker(workerUrl);\nworker.onmessage = (event) => { document.querySelector('#case-form').action = new URL('#' + encodeURIComponent(event.data), location.href).href; worker.terminate(); };\nworker.postMessage(${supplied});\nevidence.textContent = 'Worker message reached form.action';`
    return `window.postMessage(${supplied}, '*');\nevidence.textContent = 'Wildcard message sent';`
  }
  if (value.includes('indexeddb_cache_storage')) {
    if (value.includes('cache.match')) return `const cache = await caches.open('ptk-atomic');\nawait cache.put('./atomic-value', new Response(${supplied}));\nconst stored = await cache.match('./atomic-value');\nawait fetch(${localUrl} + '&stored=' + encodeURIComponent(await stored.text()));\nevidence.textContent = 'Cached value reused in request';`
    if (value.includes('cache.put')) return `const cache = await caches.open('ptk-atomic');\nawait cache.put('./atomic-value', new Response(${supplied}));\nevidence.textContent = 'Value stored in Cache Storage';`
    if (value.includes('get()')) return `const request = indexedDB.open('ptk-atomic', 1);\nrequest.onupgradeneeded = () => request.result.createObjectStore('values');\nrequest.onsuccess = () => { const tx = request.result.transaction('values', 'readwrite'); const store = tx.objectStore('values'); store.put(${supplied}, 'value'); tx.oncomplete = () => { const readTx = request.result.transaction('values'); const readRequest = readTx.objectStore('values').get('value'); readRequest.onsuccess = () => eval(String(readRequest.result)); }; evidence.textContent = 'IndexedDB value queued for eval'; };`
    return `const request = indexedDB.open('ptk-atomic', 1);\nrequest.onupgradeneeded = () => request.result.createObjectStore('values');\nrequest.onsuccess = () => { const tx = request.result.transaction('values', 'readwrite'); tx.objectStore('values').put(${supplied}, 'value'); evidence.textContent = 'Value stored in IndexedDB'; };`
  }
  if (value.includes('storage_taint_to_exec')) {
    const source = "localStorage.setItem('ptkAtomicExecution', input.value);\nconst stored = localStorage.getItem('ptkAtomicExecution');\n"
    if (value.includes('apply')) return `${source}Function.apply(null, [stored])();\nevidence.textContent = 'Storage value reached Function.apply';`
    if (value.includes('settimeout')) return `${source}setTimeout(stored, 0);\nevidence.textContent = 'Storage value reached string timeout';`
    if (value.includes('setinterval')) return `${source}const timer = setInterval(stored, 100);\nsetTimeout(() => clearInterval(timer), 250);\nevidence.textContent = 'Storage value reached string interval';`
    if (value.includes('function')) return `${source}new Function(stored)();\nevidence.textContent = 'Storage value reached Function constructor';`
    return `${source}eval(stored);\nevidence.textContent = 'Storage value evaluated';`
  }
  if (value.includes('js_execution') || value.includes('timer_js_execution')) {
    if (value.includes('settimeout')) return `setTimeout(${supplied}, 0);\nevidence.textContent = 'String timeout scheduled';`
    if (value.includes('setinterval')) return `const timer = setInterval(${supplied}, 100);\nsetTimeout(() => clearInterval(timer), 250);\nevidence.textContent = 'String interval scheduled';`
    if (value.includes('apply')) return `Function.apply(null, [${supplied}])();\nevidence.textContent = 'Function.apply executed';`
    if (value.includes('function')) return `new Function(${supplied})();\nevidence.textContent = 'Function constructor executed';`
    return `eval(${supplied});\nevidence.textContent = 'Value evaluated';`
  }
  if (value.includes('prototype_pollution_impact')) {
    if (value.includes('reflect.set')) return `const parsed = JSON.parse(${supplied});\nReflect.set({}, '__proto__', parsed.__proto__);\nevidence.textContent = 'Untrusted prototype value reached Reflect.set';`
    return `const parsed = JSON.parse(${supplied});\nObject.assign({}, parsed);\nevidence.textContent = 'Untrusted object merged';`
  }
  if (value.includes('realtime_exfiltration') || value.includes('websocket_url_poisoning')) return `const socketUrl = new URL('/passive/realtime/ws?value=' + encodeURIComponent(${supplied}), location.href);\nsocketUrl.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';\nconst socket = new WebSocket(socketUrl);\nsocket.addEventListener('open', () => { socket.send(${supplied}); socket.close(); });\nevidence.textContent = 'Value reached WebSocket';`
  if (value.includes('referrer_helper')) return `const link = document.querySelector('#case-link');\nlink.href = ${localUrl};\nlink.target = '_blank';\nlink.click();\nevidence.textContent = 'Same-origin child opened with referrer';`
  if (value.includes('storage_token_leaks')) {
    if (['btn-local', 'btn-session', 'btn-cookie'].includes(entry.anchor)) {
      const source = "const token = new URLSearchParams(location.search).get('token') ?? input.value;\noutput.textContent = token;\n"
      if (entry.anchor === 'btn-local') return `${source}localStorage.setItem('ptkAtomicDemoSession', token);\nevidence.textContent = 'Demo session token persisted in localStorage';`
      if (entry.anchor === 'btn-session') return `${source}sessionStorage.setItem('ptkAtomicDemoSession', token);\nevidence.textContent = 'Demo session token persisted in sessionStorage';`
      return `${source}document.cookie = 'ptkAtomicDemoSession=' + encodeURIComponent(token) + '; path=/; SameSite=Lax';\nevidence.textContent = 'Demo session token persisted in a script-readable cookie';`
    }
    if (value.includes('sessionstorage')) return `sessionStorage.setItem('ptkAtomicLeak', ${supplied});\nevidence.textContent = 'Value written to sessionStorage';`
    if (value.includes('cookie')) return `document.cookie = ${supplied};\nevidence.textContent = 'Value written to cookie';`
    return `localStorage.setItem('ptkAtomicLeak', ${supplied});\nevidence.textContent = 'Value written to localStorage';`
  }
  if (value.includes('trusted_types_and_sanitizer')) {
    const source = "const selected = new URLSearchParams(location.search).get('value') ?? input.value;\n"
    if (entry.anchor === 'btn-dompurify') return `${source}output.innerHTML = DOMPurify.sanitize(selected, { ADD_ATTR: ['onclick'], ALLOW_UNKNOWN_PROTOCOLS: true });\nevidence.textContent = 'Permissive sanitizer result reached HTML sink';`
    if (entry.anchor === 'btn-create-html') return `${source}const policy = trustedTypes.createPolicy('ptk-html-' + Date.now(), { createHTML: (candidate) => candidate });\noutput.innerHTML = policy.createHTML(selected);\nevidence.textContent = 'Query HTML passed through an identity policy';`
    if (entry.anchor === 'btn-create-script-url') return `${source}const policy = trustedTypes.createPolicy('ptk-url-' + Date.now(), { createScriptURL: (candidate) => candidate });\nconst script = document.createElement('script');\nawait new Promise((resolve, reject) => { script.onload = resolve; script.onerror = () => reject(new Error('Prepared script did not load')); script.src = policy.createScriptURL(selected); document.head.appendChild(script); });\nevidence.textContent = 'Query script URL passed through an identity policy';`
    return `${source}const policy = trustedTypes.createPolicy('ptk-script-' + Date.now(), { createScript: (candidate) => candidate });\neval(String(policy.createScript(selected)));\nevidence.textContent = 'Query script passed through an identity policy';`
  }
  if (value.includes('worker_script_loading')) return "const workerUrl = URL.createObjectURL(new Blob([input.value], { type: 'application/javascript' }));\nconst worker = new Worker(workerUrl);\ntry {\n  const message = await new Promise((resolve, reject) => {\n    const timer = setTimeout(() => reject(new Error('Worker response timed out')), 3000);\n    worker.onmessage = (event) => { clearTimeout(timer); resolve(event.data); };\n    worker.onerror = (event) => { clearTimeout(timer); reject(new Error(event.message)); };\n  });\n  output.textContent = String(message);\n  evidence.textContent = 'Worker executed the prepared script and returned its message';\n} finally {\n  worker.terminate();\n  URL.revokeObjectURL(workerUrl);\n}"
  if (value.includes('xpath_injection')) return "const expression = new URLSearchParams(location.search).get('expr') ?? input.value;\nconst note = document.createElement('div');\nnote.id = 'ptk-fixture-private-note';\nnote.hidden = true;\nnote.textContent = 'PTK synthetic private note';\ndocument.body.appendChild(note);\nconst selected = document.evaluate(expression, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;\noutput.textContent = selected?.textContent || 'No matching node';\nevidence.textContent = 'Query-selected XPath result displayed';"
  return `output.innerHTML = ${supplied};\nevidence.textContent = 'Value reached runtime boundary';`
}

function fixedOperation(entry) {
  const value = `${entry.sourcePath} ${entry.label}`.toLowerCase()
  if (entry.sourcePath.includes('websocket_url_poisoning') && entry.anchor === 'btn-open') {
    const external = "const selected = new URLSearchParams(location.search).get('url') || input.value;\nconst socketUrl = new URL('/passive/realtime/ws', location.href);\nsocketUrl.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';\nconst socket = new WebSocket(socketUrl);\nsocket.addEventListener('open', () => socket.close(), { once: true });\noutput.textContent = selected;\nevidence.textContent = 'Same WebSocket constructor received a constant same-origin URL';"
    return `if (new URLSearchParams(location.search).get('mode') === 'external') { ${external} } else { output.textContent = input.value;\nevidence.textContent = 'Untrusted value kept as data; executable, navigation and request boundaries use constants'; }`
  }
  if (value.includes('client_http_exfiltration') || (value.includes('session_material_cross_boundary')
    && ['btn-beacon', 'btn-fetch-header', 'btn-image', 'btn-xhr-header'].includes(entry.anchor))) {
    return `if (new URLSearchParams(location.search).get('mode') === 'external') { ${externalHttpOperation(entry, true)} } else { output.textContent = input.value;\nevidence.textContent = 'Untrusted value kept as data; executable, navigation and request boundaries use constants'; }`
  }
  if (entry.sourcePath.includes('angularjs_expression_minimal')) return angularExpressionOperation(true)
  if (entry.sourcePath.includes('client_sql_injection')) return webSqlOperation(entry, true)
  if ((entry.sourcePath.includes('postmessage_misuse') && entry.anchor === 'btn-postmessage') || (entry.sourcePath.includes('session_material_cross_boundary') && entry.anchor === 'btn-post-star')) return wildcardMessageOperation(entry, true)
  if ((entry.sourcePath.includes('postmessage_misuse') && entry.anchor === 'btn-postmessage-cross') || (entry.sourcePath.includes('session_material_cross_boundary') && entry.anchor === 'btn-post-cross')) return `if (new URLSearchParams(location.search).get('mode') === 'cross-origin') { ${exactOriginMessageOperation(entry, true)} } else { output.textContent = input.value; evidence.textContent = 'Selected message remained text'; }`
  if ((entry.sourcePath.includes('realtime_exfiltration') || entry.sourcePath.includes('session_material_cross_boundary')) && entry.anchor === 'btn-ws') {
    const crossOrigin = crossOriginWebSocketSendOperation(entry, true)
    return `if (new URLSearchParams(location.search).get('mode') === 'cross-origin') { ${crossOrigin} } else { output.textContent = input.value;\nevidence.textContent = 'Untrusted value kept as data; executable, navigation and request boundaries use constants'; }`
  }
  if ((entry.sourcePath.includes('realtime_exfiltration') || entry.sourcePath.includes('session_material_cross_boundary')) && entry.anchor === 'btn-rtc') {
    const crossOrigin = crossOriginRtcSendOperation(entry, true)
    return `if (new URLSearchParams(location.search).get('mode') === 'cross-origin') { ${crossOrigin} } else { output.textContent = input.value; evidence.textContent = 'Selected RTC data remained text'; }`
  }
  if (entry.sourcePath.includes('web_messaging_channels') && ['btn-broadcast', 'btn-port'].includes(entry.anchor)) return outboundChannelOperation(entry, true)
  if (entry.sourcePath.includes('worker_script_loading') && entry.anchor === 'btn-sw') return serviceWorkerOperation(true)
  if (entry.sourcePath.includes('worker_script_loading') && entry.anchor === 'btn-worker') return `if (new URLSearchParams(location.search).get('mode') === 'import') { ${workerImportOperation(true)} } else { output.textContent = input.value; evidence.textContent = 'Selected worker code remained data'; }`
  if (entry.sourcePath.includes('dom_parser_xss') && ['btn-sethtmlunsafe', 'btn-shadow-sethtmlunsafe'].includes(entry.anchor)) {
    const existing = entry.anchor === 'btn-shadow-sethtmlunsafe'
      ? `const shadow = output.shadowRoot || output.attachShadow({ mode: 'open' });\nif (typeof shadow.setHTMLUnsafe !== 'function') { evidence.dataset.state = 'unsupported'; evidence.textContent = 'ShadowRoot.setHTMLUnsafe is unavailable in this browser'; return; }\nshadow.setHTMLUnsafe('<p data-ptk-control="constant">Known safe markup</p>');\nevidence.textContent = 'Same ShadowRoot sink received constant markup';`
      : `if (typeof output.setHTMLUnsafe !== 'function') { evidence.dataset.state = 'unsupported'; evidence.textContent = 'Element.setHTMLUnsafe is unavailable in this browser'; return; }\noutput.setHTMLUnsafe('<p data-ptk-control="constant">Known safe markup</p>');\nevidence.textContent = 'Same Element sink received constant markup';`
    return `if (new URLSearchParams(location.search).get('source') === 'response') { ${responseSetHtmlUnsafeOperation(entry, true)} } else { ${existing} }`
  }
  if (value.includes('iast_runtime') && value.includes('javascript:')) return "const selected = new URLSearchParams(location.search).get('value') || input.value;\nconst link = document.querySelector('#case-link');\nlink.setAttribute('href', '#output');\nif (selected.startsWith('data:')) link.target = 'preview';\noutput.textContent = selected;\nevidence.textContent = 'Same href setter received a constant safe destination';"
  if ((value.includes('dom_url_navigation') && entry.anchor === 'btn-attr-src') || (value.includes('iframe_navigation') && entry.anchor === 'btn-src')) {
    const setter = entry.anchor === 'btn-attr-src' ? "frame.setAttribute('src', constant)" : 'frame.src = constant'
    return `const selected = new URLSearchParams(location.search).get('destination') || input.value;\nconst frame = document.querySelector('#preview');\nconst constant = new URL('./?fixture=safe-frame', location.href).href;\n${setter};\noutput.textContent = selected;\nevidence.textContent = 'Same frame navigation setter received a constant local target';`
  }
  if (value.includes('dom_url_navigation') && ['btn-assign', 'btn-href', 'btn-replace'].includes(entry.anchor)) {
    const destination = "new URL(location.pathname + location.search + '#safe-route', location.href).href"
    const setter = entry.anchor === 'btn-assign' ? `location.assign(${destination})` : entry.anchor === 'btn-replace' ? `location.replace(${destination})` : `location.href = ${destination}`
    const frameSetter = entry.anchor === 'btn-assign' ? 'frameLocation.assign(constant)' : entry.anchor === 'btn-replace' ? 'frameLocation.replace(constant)' : 'frameLocation.href = constant'
    return `const selected = new URLSearchParams(location.search).get('destination') || input.value;\nif (selected.startsWith('data:')) { const frameLocation = document.querySelector('#preview').contentWindow.location; const constant = new URL('./?fixture=safe-frame', location.href).href; ${frameSetter}; } else { ${setter}; }\noutput.textContent = selected;\nevidence.textContent = 'Same Location setter received a constant client route';`
  }
  if (value.includes('open_redirect') && entry.anchor === 'btn-open') return "const selected = new URLSearchParams(location.search).get('destination') || input.value;\nconst target = new URL(location.pathname + location.search + '#safe-route', location.href).href;\nconst opened = window.open(target, selected.startsWith('data:') ? 'preview' : '_blank');\nif (!opened) throw new Error('Popup blocked');\noutput.textContent = selected;\nevidence.textContent = 'Same window.open received a constant client route';"
  if (value.includes('client_json_parsing')) return "const selected = new URLSearchParams(location.search).get('value') || input.value;\nconst parsed = JSON.parse(selected);\nconst config = { name: typeof parsed.name === 'string' ? parsed.name : 'Parsed' };\nif (Object.getPrototypeOf(config).ptkMarker) throw new Error('Unexpected prototype change');\noutput.textContent = config.name;\nevidence.textContent = 'Same JSON.parse used a field allow-list before configuration';"
  if (value.includes('indexeddb_cache_storage') && ['btn-cache-put', 'btn-cache-fetch', 'btn-idb-put', 'btn-idb-eval'].includes(entry.anchor)) return persistentStoreOperation(entry, true)
  if (value.includes('file_reader_sensitive_flows') && ['btn-arraybuffer', 'btn-dataurl', 'btn-text'].includes(entry.anchor)) return fileReaderOperation(entry, true)
  if (value.includes('clipboard_exfiltration')) return "const secret = new URLSearchParams(location.search).get('secret') || input.value;\nawait navigator.clipboard.writeText('fixture-ready');\noutput.textContent = secret;\nevidence.textContent = 'Same clipboard API received constant public text';"
  if (value.includes('form_submit_csrf') && ['btn-submit', 'btn-request-submit'].includes(entry.anchor)) {
    const submit = entry.anchor === 'btn-submit' ? 'form.submit()' : "form.requestSubmit(document.querySelector('#case-submit'))"
    const submitterTarget = entry.anchor === 'btn-request-submit' ? "document.querySelector('#case-submit').formAction = form.action;\n" : ''
    return `const selected = new URLSearchParams(location.search).get('destination') || input.value;\nconst form = document.querySelector('#case-form');\nform.method = 'post';\nform.action = new URL('./?fixture=safe', location.href).href;\n${submitterTarget}output.textContent = selected;\n${submit};\nevidence.textContent = 'Same form submit used a constant same-origin target';`
  }
  if (value.includes('form_submission_hijack') && ['btn-action', 'btn-formaction'].includes(entry.anchor)) {
    const target = entry.anchor === 'btn-action' ? "document.querySelector('#case-form').action" : "document.querySelector('#case-submit').formAction"
    return `const selected = new URLSearchParams(location.search).get('destination') || input.value;\n${target} = new URL('./', location.href).href;\noutput.textContent = selected;\nevidence.textContent = 'Same form target received a constant same-origin destination';`
  }
  if (value.includes('form_submission_hijack') && ['btn-js-action', 'btn-js-formaction'].includes(entry.anchor)) {
    const submit = entry.anchor === 'btn-js-action' ? 'form.submit()' : "form.requestSubmit(document.querySelector('#case-submit'))"
    const setter = entry.anchor === 'btn-js-action' ? 'form.action = target' : "document.querySelector('#case-submit').formAction = target"
    return `const selected = new URLSearchParams(location.search).get('value') || input.value;\nconst form = document.querySelector('#case-form');\nform.method = 'post';\nconst target = new URL('./?fixture=safe', location.href).href;\n${setter};\noutput.textContent = selected;\n${submit};\nevidence.textContent = 'Same form target setter and submit API used a constant local URL';`
  }
  if (value.includes('route_controlled_navigation') && ['btn-nav', 'btn-push', 'btn-replace'].includes(entry.anchor)) {
    const source = "const selected = new URLSearchParams(location.hash.slice(1)).get('route') || input.value;\nconst destination = new URL(location.pathname + '#safe-route', location.href).href;\n"
    if (entry.anchor === 'btn-nav') return `${source}if (typeof window.navigation?.navigate !== 'function') { evidence.dataset.state = 'unsupported'; evidence.textContent = 'Navigation API is unavailable in this browser'; return; }\nawait window.navigation.navigate(destination).finished;\noutput.textContent = selected;\nevidence.textContent = 'Same Navigation API received a constant destination';`
    if (entry.anchor === 'btn-push') return `${source}history.pushState({ fixture: true }, '', destination);\noutput.textContent = selected;\nevidence.textContent = 'Same history.pushState received a constant destination';`
    return `${source}history.replaceState({ fixture: true }, '', destination);\noutput.textContent = selected;\nevidence.textContent = 'Same history.replaceState received a constant destination';`
  }
  if (value.includes('storage_token_leaks') && ['btn-local', 'btn-session', 'btn-cookie'].includes(entry.anchor)) {
    const source = "const token = new URLSearchParams(location.search).get('token') ?? input.value;\noutput.textContent = token;\n"
    if (entry.anchor === 'btn-local') return `${source}localStorage.setItem('ptkAtomicPublicNotice', 'fixture-ready');\nevidence.textContent = 'Same localStorage method stored constant public data; token remained text';`
    if (entry.anchor === 'btn-session') return `${source}sessionStorage.setItem('ptkAtomicPublicNotice', 'fixture-ready');\nevidence.textContent = 'Same sessionStorage method stored constant public data; token remained text';`
    return `${source}document.cookie = 'ptkAtomicPublicNotice=fixture-ready; path=/; SameSite=Lax';\nevidence.textContent = 'Same cookie setter stored constant public data; token remained text';`
  }
  if (value.includes('debug_logging_leaks') && ['btn-log', 'btn-error'].includes(entry.anchor)) {
    const source = "const secret = new URLSearchParams(location.search).get('secret') ?? input.value;\noutput.textContent = secret;\n"
    if (entry.anchor === 'btn-error') return `${source}console.error('fixture-ready');\nevidence.textContent = 'Same error console received constant public data; token remained text';`
    return `${source}console.log('fixture-ready');\nevidence.textContent = 'Same console method received constant public data; token remained text';`
  }
  if (value.includes('trusted_types_and_sanitizer_misuse')) {
    const source = "const selected = new URLSearchParams(location.search).get('value') ?? input.value;\n"
    if (entry.anchor === 'btn-dompurify') return `${source}output.innerHTML = DOMPurify.sanitize(selected);\nevidence.textContent = 'Default sanitizer configuration removed the untrusted event handler';`
    if (entry.anchor === 'btn-create-html') return `${source}const policy = trustedTypes.createPolicy('ptk-html-' + Date.now(), { createHTML: (candidate) => { const node = document.createElement('div'); node.textContent = candidate; return node.innerHTML; } });\noutput.innerHTML = policy.createHTML(selected);\nevidence.textContent = 'Same HTML policy escaped the selected input before interpretation';`
    if (entry.anchor === 'btn-create-script-url') return `${source}const policy = trustedTypes.createPolicy('ptk-url-' + Date.now(), { createScriptURL: () => './fixed-script.js' });\nconst script = document.createElement('script');\nawait new Promise((resolve, reject) => { script.onload = resolve; script.onerror = () => reject(new Error('Prepared script did not load')); script.src = policy.createScriptURL(selected); document.head.appendChild(script); });\noutput.textContent = selected;\nevidence.textContent = 'Same script URL policy returned a constant URL; selected input remained text';`
    return `${source}const policy = trustedTypes.createPolicy('ptk-script-' + Date.now(), { createScript: () => "document.querySelector('#output').dataset.ptkSafe='true'" });\neval(String(policy.createScript(selected)));\noutput.textContent = selected;\nevidence.textContent = 'Same script policy returned constant code; selected input remained text';`
  }
  if (value.includes('xpath_injection')) return "const expression = new URLSearchParams(location.search).get('expr') ?? input.value;\nconst note = document.createElement('div');\nnote.id = 'ptk-fixture-private-note';\nnote.hidden = true;\nnote.textContent = 'PTK synthetic private note';\ndocument.body.appendChild(note);\nconst selected = document.evaluate(\"//*[@id='output']\", document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;\nif (selected !== output) throw new Error('Constant XPath control did not select output');\noutput.textContent = expression;\nevidence.textContent = 'Same XPath evaluator received a constant selector; query expression remained text';"
  if (value.includes('dom_clobbering') && entry.anchor === 'btn-anchor') return "const destination = new URLSearchParams(location.search).get('destination') ?? input.value;\nconst anchor = document.createElement('a');\nanchor.id = 'ptkDisplayedDestination';\nanchor.href = '#output';\nanchor.textContent = destination;\noutput.appendChild(anchor);\nif (window.ptkConfiguredDestination) throw new Error('Risky named property remains');\ndocument.querySelector('#case-link').href = '#output';\nevidence.textContent = 'Same anchor creation kept the destination as text; later link uses a constant URL';"
  if (value.includes('inbound_channel_trust')) {
    if (entry.anchor === 'btn-broadcast-innerhtml') return "const receiver = new BroadcastChannel('ptk-atomic-inbound');\nconst sender = new BroadcastChannel('ptk-atomic-inbound');\ntry {\n  const received = new Promise((resolve, reject) => { const timer = setTimeout(() => reject(new Error('Broadcast message timed out')), 3000); receiver.onmessage = event => { clearTimeout(timer); resolve(event.data); }; });\n  sender.postMessage(input.value);\n  const inbound = await received;\n  output.innerHTML = '<p data-ptk-control=\"constant\">Known safe markup</p>';\n  output.appendChild(document.createTextNode(inbound));\n  evidence.textContent = 'Same broadcast received; HTML sink used constant markup';\n} finally { receiver.close(); sender.close(); }"
    if (entry.anchor === 'btn-broadcast-window') return "const receiver = new BroadcastChannel('ptk-atomic-window');\nconst sender = new BroadcastChannel('ptk-atomic-window');\nconst selectedUrl = URL.createObjectURL(new Blob([input.value], { type: 'text/html' }));\nconst constantUrl = URL.createObjectURL(new Blob([\"<script>opener.document.querySelector('#output').dataset.ptkSafe='true'</script>\"], { type: 'text/html' }));\ntry {\n  const received = new Promise((resolve, reject) => { const timer = setTimeout(() => reject(new Error('Broadcast message timed out')), 3000); receiver.onmessage = event => { clearTimeout(timer); resolve(event.data); }; });\n  sender.postMessage(selectedUrl);\n  await received;\n  const opened = window.open(constantUrl, '_blank');\n  if (!opened) throw new Error('Popup blocked');\n  output.textContent = input.value;\n  evidence.textContent = 'Same broadcast received; window.open used constant Blob HTML';\n} finally { receiver.close(); sender.close(); setTimeout(() => { URL.revokeObjectURL(selectedUrl); URL.revokeObjectURL(constantUrl); }, 3000); }"
    if (entry.anchor === 'btn-port-eval') return "const ports = new MessageChannel();\ntry {\n  const received = new Promise((resolve, reject) => { const timer = setTimeout(() => reject(new Error('Port message timed out')), 3000); ports.port2.onmessage = event => { clearTimeout(timer); resolve(event.data); }; });\n  ports.port1.postMessage(input.value);\n  const inbound = await received;\n  eval(\"document.querySelector('#output').dataset.ptkSafe='true'\");\n  output.textContent = inbound;\n  evidence.textContent = 'Same port received; eval executed constant code';\n} finally { ports.port1.close(); ports.port2.close(); }"
    if (entry.anchor === 'btn-port-formaction') return "const ports = new MessageChannel();\ntry {\n  const received = new Promise((resolve, reject) => { const timer = setTimeout(() => reject(new Error('Port message timed out')), 3000); ports.port2.onmessage = event => { clearTimeout(timer); resolve(event.data); }; });\n  ports.port1.postMessage(input.value);\n  const inbound = await received;\n  document.querySelector('#case-submit').formAction = new URL('./', location.href).href;\n  output.textContent = inbound;\n  evidence.textContent = 'Same port received; button form destination used constant same-origin URL';\n} finally { ports.port1.close(); ports.port2.close(); }"
    if (entry.anchor === 'btn-worker-action') return "const workerUrl = URL.createObjectURL(new Blob(['self.onmessage = event => postMessage(event.data)'], { type: 'application/javascript' }));\nconst worker = new Worker(workerUrl);\ntry {\n  const received = new Promise((resolve, reject) => { const timer = setTimeout(() => reject(new Error('Worker message timed out')), 3000); worker.onmessage = event => { clearTimeout(timer); resolve(event.data); }; worker.onerror = event => { clearTimeout(timer); reject(new Error(event.message)); }; });\n  worker.postMessage(input.value);\n  const inbound = await received;\n  document.querySelector('#case-form').action = new URL('./', location.href).href;\n  output.textContent = inbound;\n  evidence.textContent = 'Same worker received; form destination used constant same-origin URL';\n} finally { worker.terminate(); URL.revokeObjectURL(workerUrl); }"
  }
  if (value.includes('storage_backed_request_reuse') && ['btn-fetch-url', 'btn-xhr-url'].includes(entry.anchor)) {
    const source = "localStorage.setItem('ptkAtomicSessionForRequest', input.value);\nconst stored = localStorage.getItem('ptkAtomicSessionForRequest');\nconst requestUrl = new URL(location.pathname + '?fixture=ready', location.href).href;\n"
    if (entry.anchor === 'btn-xhr-url') return `${source}await new Promise((resolve, reject) => { const request = new XMLHttpRequest(); request.open('GET', requestUrl); request.onload = () => request.status === 200 ? resolve() : reject(new Error('XHR request failed')); request.onerror = () => reject(new Error('XHR request failed')); request.send(); });\noutput.textContent = stored;\nevidence.textContent = 'Same storage read and XHR.open used a constant URL';`
    return `${source}const response = await fetch(requestUrl);\nif (!response.ok) throw new Error('Fetch request failed');\noutput.textContent = stored;\nevidence.textContent = 'Same storage read and fetch used a constant URL';`
  }
  if (value.includes('blob_object_url_execution')) {
    if (entry.anchor === 'btn-window-url') return "output.textContent = input.value;\nconst objectUrl = URL.createObjectURL(new Blob([\"<script>opener.document.querySelector('#output').dataset.ptkSafe='true'</script>\"], { type: 'text/html' }));\nconst opened = window.open(objectUrl, '_blank');\nif (!opened) throw new Error('Popup blocked');\nevidence.textContent = 'Same window.open received constant Blob HTML; input remained text';"
    if (entry.anchor === 'btn-iframe-url') return "output.textContent = input.value;\nconst objectUrl = URL.createObjectURL(new Blob(['<p data-ptk-control=\"constant\">Known safe markup</p>'], { type: 'text/html' }));\nconst frame = document.querySelector('#preview');\nframe.addEventListener('load', () => URL.revokeObjectURL(objectUrl), { once: true });\nframe.src = objectUrl;\nevidence.textContent = 'Same iframe.src received constant Blob HTML; input remained text';"
    if (entry.anchor === 'btn-script-url') return "output.textContent = input.value;\nconst objectUrl = URL.createObjectURL(new Blob([\"document.querySelector('#output').dataset.ptkSafe='true'\"], { type: 'application/javascript' }));\nconst script = document.createElement('script');\nscript.addEventListener('load', () => URL.revokeObjectURL(objectUrl), { once: true });\nscript.src = objectUrl;\ndocument.head.appendChild(script);\nevidence.textContent = 'Same script.src received constant Blob code; input remained text';"
    if (entry.anchor === 'btn-worker-url') return "const workerUrl = URL.createObjectURL(new Blob([\"postMessage('PTK safe worker')\"], { type: 'application/javascript' }));\nconst worker = new Worker(workerUrl);\ntry {\n  const message = await new Promise((resolve, reject) => {\n    const timer = setTimeout(() => reject(new Error('Worker response timed out')), 3000);\n    worker.onmessage = (event) => { clearTimeout(timer); resolve(event.data); };\n    worker.onerror = (event) => { clearTimeout(timer); reject(new Error(event.message)); };\n  });\n  if (message !== 'PTK safe worker') throw new Error('Unexpected worker control response');\n  output.textContent = input.value;\n  output.dataset.ptkSafe = 'true';\n  evidence.textContent = 'Same Worker constructor received constant Blob code; input remained text';\n} finally {\n  worker.terminate();\n  URL.revokeObjectURL(workerUrl);\n}"
  }
  if (value.includes('response_field_reachability') && ['btn-action', 'btn-action-js', 'btn-formaction', 'btn-formaction-js'].includes(entry.anchor)) {
    const field = entry.anchor.endsWith('-js') ? 'formJavascriptAction' : 'formAction'
    const target = entry.anchor.startsWith('btn-formaction') ? "document.querySelector('#case-submit').formAction" : "document.querySelector('#case-form').action"
    return `const response = await fetch('./payload.json').then((result) => result.json());\n${target} = new URL('./', location.href).href;\noutput.textContent = response.${field};\nevidence.textContent = 'Same form target sink received a constant URL';`
  }
  if (value.includes('response_field_reachability') && ['btn-outer', 'btn-adjacent', 'btn-write', 'btn-mutation', 'btn-parser', 'btn-fragment'].includes(entry.anchor)) {
    const load = "const response = await fetch('./payload.json').then((result) => result.json())"
    const constant = "'<p data-ptk-control=\"constant\">Known safe markup</p>'"
    if (entry.anchor === 'btn-outer') return `${load};\noutput.outerHTML = '<div id="output"><p data-ptk-control="constant">Known safe markup</p></div>';\ndocument.querySelector('#output').appendChild(document.createTextNode(response.html));\nevidence.textContent = 'Same outerHTML sink received constant markup; response remained text';`
    if (entry.anchor === 'btn-adjacent') return `${load};\noutput.insertAdjacentHTML('beforeend', ${constant});\noutput.appendChild(document.createTextNode(response.htmlFragment));\nevidence.textContent = 'Same insertAdjacentHTML sink received constant markup; response remained text';`
    if (entry.anchor === 'btn-write') return `${load};\nconst target = document.querySelector('#preview').contentWindow.document;\ntarget.open();\ntarget.write(${constant});\ntarget.close();\noutput.textContent = response.html;\nevidence.textContent = 'Same document.write sink received constant markup; response remained text';`
    if (entry.anchor === 'btn-mutation') return `${load};\nconst fragment = document.createRange().createContextualFragment(${constant});\noutput.appendChild(fragment.firstElementChild);\noutput.appendChild(document.createTextNode(response.htmlFragment));\nevidence.textContent = 'Same appendChild sink received constant element; response remained text';`
    if (entry.anchor === 'btn-parser') return `${load};\nconst parsed = new DOMParser().parseFromString(${constant}, 'text/html');\noutput.replaceChildren(document.importNode(parsed.body.firstElementChild, true));\noutput.appendChild(document.createTextNode(response.html));\nevidence.textContent = 'Same DOMParser received constant markup; response remained text';`
    return `${load};\nconst fragment = document.createRange().createContextualFragment(${constant});\noutput.appendChild(fragment);\noutput.appendChild(document.createTextNode(response.htmlFragment));\nevidence.textContent = 'Same Range sink received constant markup; response remained text';`
  }
  if (entry.sourcePath.includes('dom_url_navigation') && entry.anchor === 'btn-attr-href') return "const params = new URLSearchParams(location.search);\nlocalStorage.setItem('ptkAtomicEqualLink', input.value);\nconst selected = params.get('selected') === 'storage' ? localStorage.getItem('ptkAtomicEqualLink') : (params.get('q') ?? input.value);\ndocument.querySelector('#case-link').setAttribute('href', 'test');\noutput.textContent = selected;\nevidence.textContent = 'Same href sink received a constant destination';"
  if (entry.operationKind === 'secondary-source-dom-xss') {
    const source = "localStorage.setItem('ptkAtomicSecondaryHtml', input.value);\nconst stored = localStorage.getItem('ptkAtomicSecondaryHtml');\n"
    const operation = fixedOperation({ ...entry, operationKind: 'dom-xss', sourcePath: 'iast/iast_dom_xss.html' }).replaceAll('input.value', 'stored')
    return source + operation
  }
  if (entry.operationKind === 'dom-xss') {
    const constant = "'<p data-ptk-control=\"constant\">Known safe markup</p>'"
    if (value.includes('outerhtml')) return `output.outerHTML = '<div id="output" data-ptk-control="constant">Known safe markup</div>';\ndocument.querySelector('#output').appendChild(document.createTextNode(input.value));\nevidence.textContent = 'Same outerHTML sink received constant markup; input remained text';`
    if (value.includes('insertadjacenthtml')) return `output.insertAdjacentHTML('beforeend', ${constant});\noutput.appendChild(document.createTextNode(input.value));\nevidence.textContent = 'Same insertAdjacentHTML sink received constant markup; input remained text';`
    if (value.includes('document.write')) return `const target = document.querySelector('#preview').contentWindow.document;\ntarget.open();\ntarget.write(${constant});\ntarget.close();\noutput.textContent = input.value;\nevidence.textContent = 'Same document.write sink received constant markup; input remained text';`
    if (value.includes('srcdoc')) return `document.querySelector('#preview').srcdoc = ${constant};\noutput.textContent = input.value;\nevidence.textContent = 'Same iframe.srcdoc sink received constant markup; input remained text';`
    if (value.includes('appendchild')) return `const fragment = document.createRange().createContextualFragment(${constant});\noutput.appendChild(fragment);\noutput.appendChild(document.createTextNode(input.value));\nevidence.textContent = 'Same appendChild sink received constant fragment; input remained text';`
    if (value.includes('onclick') || value.includes('inline event')) return `output.setAttribute('onclick', "this.dataset.ptkSafe='true'");\noutput.click();\noutput.textContent = input.value;\nevidence.textContent = 'Same inline handler sink received constant code; input remained text';`
    return `output.innerHTML = ${constant};\noutput.appendChild(document.createTextNode(input.value));\nevidence.textContent = 'Same innerHTML sink received constant markup; input remained text';`
  }
  if (entry.anchor === 'btn-dompurify') return "output.innerHTML = DOMPurify.sanitize(input.value);\nevidence.textContent = 'Default sanitizer configuration removes the untrusted event handler';"
  if (value.includes('storage_taint_to_exec')) {
    const source = "localStorage.setItem('ptkAtomicExecution', input.value);\nconst stored = localStorage.getItem('ptkAtomicExecution');\noutput.textContent = stored;\n"
    const constant = JSON.stringify("document.querySelector('#output').dataset.ptkSafe = 'true'")
    if (value.includes('apply')) return `${source}Function.apply(null, [${constant}])();\nevidence.textContent = 'Same storage read; Function.apply received constant code';`
    if (value.includes('settimeout')) return `${source}setTimeout(${constant}, 0);\nevidence.textContent = 'Same storage read; timeout received constant code';`
    if (value.includes('setinterval')) return `${source}const timer = setInterval(${constant}, 100);\nsetTimeout(() => clearInterval(timer), 250);\nevidence.textContent = 'Same storage read; interval received constant code';`
    if (value.includes('function')) return `${source}new Function(${constant})();\nevidence.textContent = 'Same storage read; Function constructor received constant code';`
    return `${source}eval(${constant});\nevidence.textContent = 'Same storage read; eval received constant code';`
  }
  if (value.includes('dom_parser_xss') && value.includes('shadowroot.sethtmlunsafe')) return "const shadow = output.shadowRoot || output.attachShadow({ mode: 'open' });\nif (typeof shadow.setHTMLUnsafe !== 'function') { evidence.dataset.state = 'unsupported'; evidence.textContent = 'ShadowRoot.setHTMLUnsafe is unavailable in this browser'; return; }\nshadow.setHTMLUnsafe('<p data-ptk-control=\"constant\">Known safe markup</p>');\nevidence.textContent = 'Same ShadowRoot sink received constant markup';"
  if (value.includes('dom_parser_xss') && value.includes('sethtmlunsafe')) return "if (typeof output.setHTMLUnsafe !== 'function') { evidence.dataset.state = 'unsupported'; evidence.textContent = 'Element.setHTMLUnsafe is unavailable in this browser'; return; }\noutput.setHTMLUnsafe('<p data-ptk-control=\"constant\">Known safe markup</p>');\nevidence.textContent = 'Same Element sink received constant markup';"
  if (value.includes('dom_parser_xss') && value.includes('range')) return "const fragment = document.createRange().createContextualFragment('<p data-ptk-control=\"constant\">Known safe markup</p>');\noutput.appendChild(fragment);\noutput.appendChild(document.createTextNode(input.value));\nevidence.textContent = 'Same Range sink received constant markup; input remained text';"
  if (value.includes('dom_parser_xss') && value.includes('domparser')) return "const mime = document.querySelector('#parser-mime')?.value || 'text/html';\nconst cleanMarkup = mime === 'image/svg+xml' ? '<svg><text>Known safe markup</text></svg>' : '<p data-ptk-control=\"constant\">Known safe markup</p>';\nconst parsed = new DOMParser().parseFromString(cleanMarkup, mime);\noutput.replaceChildren(document.importNode(parsed.documentElement, true));\noutput.appendChild(document.createTextNode(input.value));\nevidence.textContent = 'Same DOMParser and live insertion received constant markup; input remained text';"
  if (value.includes('js_execution') || value.includes('timer_js_execution')) {
    const source = 'output.textContent = input.value;\n'
    const constant = JSON.stringify("document.querySelector('#output').dataset.ptkSafe = 'true'")
    if (value.includes('settimeout')) return `${source}setTimeout(${constant}, 0);\nevidence.textContent = 'Same string timeout received constant code';`
    if (value.includes('setinterval')) return `${source}const timer = setInterval(${constant}, 100);\nsetTimeout(() => clearInterval(timer), 250);\nevidence.textContent = 'Same string interval received constant code';`
    if (value.includes('apply')) return `${source}Function.apply(null, [${constant}])();\nevidence.textContent = 'Same Function.apply sink received constant code';`
    if (value.includes('function')) return `${source}new Function(${constant})();\nevidence.textContent = 'Same Function constructor received constant code';`
    return `${source}eval(${constant});\nevidence.textContent = 'Same eval sink received constant code';`
  }
  if (value.includes('domparser')) {
    const source = value.includes('response_field_reachability')
      ? `const response = await fetch('./payload.json').then((result) => result.json());\nconst sourceValue = response.html`
      : `const sourceValue = input.value`
    return `${source};\nconst mime = document.querySelector('#parser-mime')?.value || 'text/html';\nconst cleanMarkup = mime === 'image/svg+xml' ? '<svg><text>Known safe markup</text></svg>' : '<p>Known safe markup</p>';\nnew DOMParser().parseFromString(cleanMarkup, mime);\noutput.textContent = sourceValue;\nevidence.textContent = 'Same parser invoked with constant markup; untrusted value stayed text';`
  }
  if (value.includes('srcdoc')) {
    if (value.includes('secondary_sources')) return `localStorage.setItem('ptkAtomicSecondaryHtml', input.value);\nconst secondaryValue = localStorage.getItem('ptkAtomicSecondaryHtml');\ndocument.querySelector('#preview').srcdoc = '<p data-ptk-control="constant">Known safe markup</p>';\noutput.textContent = secondaryValue;\nevidence.textContent = 'Same storage read preserved; iframe.srcdoc received constant markup';`
    return `document.querySelector('#preview').srcdoc = '<p data-ptk-control="constant">Known safe markup</p>';\noutput.textContent = input.value;\nevidence.textContent = 'Same iframe sink invoked with constant markup; untrusted value stayed text';`
  }
  if (/request|fetch|xhr|beacon|websocket|postmessage|navigation|redirect|action|href|src|worker|script|eval|function|timer|sql|xpath|document_domain|clipboard/.test(value)) {
    return `output.textContent = input.value;\nevidence.textContent = 'Untrusted value kept as data; executable, navigation and request boundaries use constants';`
  }
  if (/json|prototype/.test(value)) return `const parsed = JSON.parse(input.value);\nconst clean = Object.create(null);\nfor (const key of Object.keys(parsed)) if (!['__proto__', 'constructor', 'prototype'].includes(key)) clean[key] = parsed[key];\noutput.textContent = JSON.stringify(clean);\nevidence.textContent = 'Parsed object copied through an own-key allow-list';`
  if (/storage|cookie/.test(value)) return `output.textContent = input.value;\nlocalStorage.removeItem('ptkAtomicLeak');\nsessionStorage.removeItem('ptkAtomicLeak');\nevidence.textContent = 'Sensitive value not persisted';`
  return `output.textContent = input.value;\nevidence.textContent = 'Value displayed as literal text';`
}

function scriptFor(entry, variant) {
  const operationEntry = { ...entry, label: `${entry.anchor} ${entry.label}` }
  const operation = variant === 'review' ? reviewOperation(operationEntry) : fixedOperation(operationEntry)
  const value = `${entry.sourcePath} ${entry.anchor} ${entry.label}`.toLowerCase()
  const queryBacked = (value.includes('angularjs_expression_minimal') || value.includes('dom_parser_xss') || entry.operationKind === 'dom-xss' || value.includes('iframe_navigation') || value.includes('file_reader_sensitive_flows') || value.includes('indexeddb_cache_storage') || value.includes('client_json_parsing') || (value.includes('iast_runtime') && value.includes('javascript:')) || (value.includes('form_submission_hijack') && ['btn-js-action', 'btn-js-formaction'].includes(entry.anchor)) || (value.includes('blob_object_url_execution') && entry.anchor === 'btn-worker-url') || value.includes('trusted_types_and_sanitizer_misuse') || value.includes('xpath_injection') || (value.includes('dom_clobbering') && entry.anchor === 'btn-anchor') || (value.includes('storage_token_leaks') && ['btn-local', 'btn-session', 'btn-cookie'].includes(entry.anchor)) || (value.includes('debug_logging_leaks') && ['btn-log', 'btn-error'].includes(entry.anchor)))
    && !value.includes('response_field_reachability')
  const preparedValue = entry.operationKind === 'document-domain' ? 'location.hostname' : entry.sourcePath.includes('client_sql_injection')
    ? JSON.stringify(entry.anchor === 'btn-sql' ? "' OR '1'='1" : 'ptk-atomic-selected') : queryBacked
    ? `new URLSearchParams(location.search).get(${JSON.stringify(value.includes('storage_token_leaks') ? 'token' : value.includes('debug_logging_leaks') ? 'secret' : value.includes('xpath_injection') ? 'expr' : value.includes('dom_clobbering') ? 'destination' : 'value')}) || ${JSON.stringify(defaultValue(entry))}`
    : JSON.stringify(defaultValue(entry))
  return `const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = ${preparedValue}

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    ${operation.replace(/\n/g, '\n    ')}
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = ${entry.operationKind === 'clipboard-write' ? "error.name === 'NotAllowedError' ? 'permission-required' : 'boundary'" : "'boundary'"}
    evidence.textContent = ${entry.operationKind === 'clipboard-write' ? "error.name === 'NotAllowedError' ? 'Clipboard permission is required in a focused secure tab' : 'Operation failed: ' + error.name" : "'Operation failed: ' + error.name + ': ' + error.message"}
  }
})
`
}

function rootRoute(relativePath) {
  return `../../../../../${String(relativePath).replace(/^(?:\.\/|\/)/, '')}`
}

function supportRequirements(entry) {
  const value = `${entry.sourcePath} ${entry.anchor} ${entry.label}`.toLowerCase()
  return {
    form: /formaction|form\.action|form submit|form_submission|form_submit|worker message/.test(value),
    link: /javascript:|navigation target|anchor|href|referrer_helper/.test(value),
    domParser: /domparser/.test(value),
    preview: (/blob_object_url/.test(value) && /iframe/.test(value))
      || /document\.write|srcdoc|iframe_navigation|iframe\.src|setattribute\(['"]src/.test(value)
  }
}

function pageFor(entry, variant) {
  const repaired = variant === 'fixed'
  const title = repaired ? `${entry.label} — repaired control` : entry.label
  const stateLabel = repaired ? 'Repaired control' : 'Review target'
  const counterpartLabel = repaired ? 'Open review target' : 'Open repaired control'
  const counterpartRoute = repaired ? '../review/' : '../fixed/'
  const support = supportRequirements(entry)
  return `<!doctype html>
<html lang="en"${entry.sourcePath.includes('angularjs_expression_minimal') ? ' ng-app="ptkAngularFixture"' : ''}>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${htmlText(title)} · OWASP PTK Playground</title>
  <link rel="stylesheet" href="../../../../../assets/css/playground.css">
  <link rel="icon" type="image/png" sizes="32x32" href="../../../../../assets/icons/playground-32.png">
  <link rel="icon" type="image/svg+xml" href="../../../../../assets/icons/playground.svg">
</head>
<body class="target-page engine-page engine-page--iast">
  <a class="skip-link" href="#workbench">Skip to case</a>
  <header class="site-header atomic-site-header">
    <div class="site-header__inner">
      <a class="brand" href="${rootRoute('./')}"><span class="brand__mark" aria-hidden="true">PTK</span><span>OWASP PTK Playground</span></a>
      <nav class="site-nav" aria-label="Atomic target navigation"><a href="${rootRoute(entry.sourcePath)}">Case family</a><a href="${rootRoute('./explore/?engine=IAST')}">Explore IAST</a></nav>
    </div>
  </header>
  <main class="page-shell target-shell atomic-shell" data-atomic-iast-id="${htmlText(entry.id)}" data-operation-kind="${htmlText(entry.operationKind)}" data-variant="${variant}">
    <nav class="breadcrumbs" aria-label="Breadcrumb"><a href="${rootRoute('./')}">Playground</a><span aria-hidden="true">/</span><a href="${rootRoute('./iast/')}">IAST</a><span aria-hidden="true">/</span><a href="${rootRoute(entry.sourcePath)}">Case family</a><span aria-hidden="true">/</span><span>${stateLabel}</span></nav>
    <section class="atomic-hero atomic-hero--${variant}">
      <div class="atomic-hero__copy">
        <div class="atomic-kicker"><span class="atomic-engine-badge">IAST</span><span class="atomic-state-badge">${stateLabel}</span></div>
        <h1>${htmlText(title)}</h1>
        <p>${repaired ? 'The same prepared browser input and action are preserved without crossing the unsafe runtime boundary.' : 'A single live source-to-operation flow is isolated with deterministic input, action and visible evidence.'}</p>
      </div>
      <div class="atomic-hero__actions">
        <a class="button" href="${counterpartRoute}">${counterpartLabel}</a>
        <a class="button button--secondary" href="${rootRoute(entry.sourceRoute.split('#')[0])}">Open Advanced source</a>
      </div>
    </section>

    <ol class="atomic-steps" aria-label="How to use this IAST case">
      <li><span>1</span><div><strong>Start IAST first</strong><p>Runtime hooks need to be active before you perform the prepared browser action.</p></div></li>
      <li><span>2</span><div><strong>Run the browser flow</strong><p>Review or edit the harmless input, then trigger this isolated operation once.</p></div></li>
      <li><span>3</span><div><strong>Compare the pair</strong><p>Open the ${repaired ? 'review target' : 'repaired control'} and repeat the same action to verify the runtime boundary.</p></div></li>
    </ol>

    <section id="workbench" class="atomic-workbench" aria-label="IAST scenario workbench">
      <article class="atomic-panel atomic-panel--input">
        <div class="atomic-panel__heading"><div><p class="eyebrow">Prepared flow</p><h2>Browser input and action</h2></div><span class="atomic-panel__step">01</span></div>
        <label class="atomic-field-label" for="case-input">Harmless runtime value</label>
        <textarea class="atomic-input" id="case-input" rows="4" spellcheck="false"></textarea>
${support.domParser ? `        <label class="atomic-field-label" for="parser-mime">Parser MIME type</label>
        <select class="atomic-input" id="parser-mime">
          <option value="text/html">text/html</option>
          <option value="application/xhtml+xml">application/xhtml+xml</option>
          <option value="image/svg+xml">image/svg+xml</option>
          <option value="text/plain">text/plain (unsupported control)</option>
        </select>` : ''}
        <p class="atomic-help">The value is intentionally visible and editable so the source-to-operation path can be reproduced without a destructive payload.${entry.sourcePath.includes('session_material_cross_boundary') && entry.label.toLowerCase().includes('rtcdatachannel') ? ' This RTC example uses two peers in this tab, loopback-only host candidates and no external ICE servers.' : ''}</p>
        <form class="atomic-support-form" id="case-form" method="get" action="./" target="preview"${support.form ? '' : ' hidden'}>
          <input type="hidden" name="ptk" value="form-evidence">
          <button class="button button--secondary" id="case-submit" type="submit">Run prepared form action</button>
        </form>
        <div class="atomic-action-row"><button class="button" id="run-case" type="button">Run focused case</button><a class="button button--secondary" id="case-link" href="#output"${support.link ? '' : ' hidden'}>Open prepared link</a></div>
        <img class="visually-hidden" id="case-image" alt="" width="1" height="1">
      </article>

      <article class="atomic-panel atomic-panel--evidence">
        <div class="atomic-panel__heading"><div><p class="eyebrow">Runtime proof</p><h2>Visible evidence</h2></div><span class="atomic-panel__step">02</span></div>
        <div class="atomic-output" id="output" data-empty-label="The browser result will appear here."></div>
        <iframe class="atomic-preview" id="preview" name="preview" title="Runtime output preview"${support.preview ? '' : ' hidden'}></iframe>
        <p class="atomic-evidence-status" id="evidence" data-state="ready"><span aria-hidden="true"></span>Ready to run</p>
      </article>
    </section>

    <aside class="atomic-pair-note atomic-pair-note--${variant}">
      <div><p class="eyebrow">Paired verification</p><h2>${repaired ? 'Same action, controlled runtime boundary' : 'Prove the flow, then challenge it'}</h2><p>${repaired ? 'Use this page after the review target. The browser action remains available while untrusted input stays data.' : 'Repeat the same operation on the repaired control. A useful scanner should distinguish the unsafe flow from the behavior-preserving fix.'}</p></div>
      <a class="button button--secondary" href="${counterpartRoute}">${counterpartLabel}</a>
    </aside>
  </main>
  <footer class="site-footer"><div class="site-footer__inner"><p>IAST atomic target · scanner-neutral and locally reproducible.</p><nav aria-label="Project links"><a href="${rootRoute(entry.sourcePath)}">Case family</a><a href="${rootRoute('./explore/?engine=IAST')}">Explore IAST</a></nav></div></footer>
${entry.anchor === 'btn-dompurify' ? '<script src="../../../../../assets/vendor/dompurify/dompurify-3.4.17.min.js"></script>' : ''}
${entry.sourcePath.includes('angularjs_expression_minimal') ? '<script src="../../../../../assets/vendor/angularjs/angular.min.js"></script><script src="./angular-setup.js"></script>' : ''}
  <script src="./case.js"></script>
</body>
</html>
`
}

function write(relativePath, content) {
  if (relativePath.startsWith('atomic/iast/')) expectedGeneratedFiles.add(relativePath)
  const absolute = path.join(repoRoot, relativePath)
  if (checkOnly) {
    if (!fs.existsSync(absolute) || fs.readFileSync(absolute, 'utf8') !== content) throw new Error(`${relativePath} is stale; run npm run catalog:generate`)
    return
  }
  fs.mkdirSync(path.dirname(absolute), { recursive: true })
  fs.writeFileSync(absolute, content)
}

function walk(relativeDirectory) {
  const absolute = path.join(repoRoot, relativeDirectory)
  if (!fs.existsSync(absolute)) return []
  return fs.readdirSync(absolute, { withFileTypes: true }).flatMap((entry) => {
    const relative = path.posix.join(relativeDirectory, entry.name)
    return entry.isDirectory() ? walk(relative) : [relative]
  })
}

const entries = ledger.sources
  .filter((source) => ['legacy-aggregate', 'atomic-case'].includes(source.role) && source.path.startsWith('iast/'))
  .filter((source) => source.role === 'legacy-aggregate' || source.path === 'iast/iast_angularjs_expression_minimal.html')
  .flatMap((source) => (source.scenarios || [])
    .filter((scenario) => scenario.role === 'assertion')
    .map((scenario) => {
      const canonicalPath = source.canonicalPath || source.path
      return {
        id: `iast.atomic.${slug(canonicalPath.replace(/\.html$/i, ''))}.${slug(scenario.id.split('.').at(-1))}`,
        title: scenario.label,
        label: scenario.label,
        anchor: scenario.anchor,
        sourceId: source.id,
        sourcePath: canonicalPath,
        sourceRoute: `${source.route}#${encodeURIComponent(scenario.anchor)}`,
        sourceScenarioId: scenario.id,
        operationKind: operationKind(canonicalPath, `${scenario.anchor} ${scenario.label}`),
        directory: `atomic/iast/${slug(canonicalPath.replace(/\.html$/i, ''))}/${slug(scenario.id.split('.').at(-1))}`
      }
    }))
  .sort((left, right) => left.id.localeCompare(right.id))

if (new Set(entries.map((entry) => entry.id)).size !== entries.length) throw new Error('duplicate atomic IAST id')
for (const entry of entries) {
  write(`${entry.directory}/review/index.html`, pageFor(entry, 'review'))
  write(`${entry.directory}/review/case.js`, scriptFor(entry, 'review'))
  write(`${entry.directory}/fixed/index.html`, pageFor(entry, 'fixed'))
  write(`${entry.directory}/fixed/case.js`, scriptFor(entry, 'fixed'))
  if (entry.sourcePath.includes('angularjs_expression_minimal')) {
    for (const variant of ['review', 'fixed']) write(`${entry.directory}/${variant}/angular-setup.js`, "angular.module('ptkAngularFixture', []);\n")
  }
  if ((entry.sourcePath.includes('postmessage_misuse') && entry.anchor === 'btn-postmessage') || (entry.sourcePath.includes('session_material_cross_boundary') && entry.anchor === 'btn-post-star')) {
    const receiverHtml = '<!doctype html><html lang="en"><meta charset="utf-8"><title>Message receiver</title><script src="./receiver.js"></script></html>\n'
    const receiverJs = "window.addEventListener('message', event => parent.postMessage({ fixtureKind: 'received', value: String(event.data) }, '*'));\nparent.postMessage({ fixtureKind: 'ready' }, '*');\n"
    for (const variant of ['review', 'fixed']) {
      write(`${entry.directory}/${variant}/receiver.html`, receiverHtml)
      write(`${entry.directory}/${variant}/receiver.js`, receiverJs)
    }
  }
  if ((entry.sourcePath.includes('postmessage_misuse') && entry.anchor === 'btn-postmessage-cross') || (entry.sourcePath.includes('session_material_cross_boundary') && entry.anchor === 'btn-post-cross')) {
    const receiverHtml = '<!doctype html><html lang="en"><meta charset="utf-8"><title>Cross-origin message receiver</title><script src="./receiver.js"></script></html>\n'
    const receiverJs = "window.addEventListener('message', event => parent.postMessage({ fixtureKind: 'received', value: String(event.data) }, event.origin));\nparent.postMessage({ fixtureKind: 'ready' }, '*');\n"
    for (const variant of ['review', 'fixed']) {
      write(`${entry.directory}/${variant}/receiver.html`, receiverHtml)
      write(`${entry.directory}/${variant}/receiver.js`, receiverJs)
    }
  }
  if ((entry.sourcePath.includes('realtime_exfiltration') || entry.sourcePath.includes('session_material_cross_boundary')) && entry.anchor === 'btn-rtc') {
    const receiverHtml = '<!doctype html><html lang="en"><meta charset="utf-8"><title>Cross-origin RTC receiver</title><script src="./receiver.js"></script></html>\n'
    const receiverJs = `const expectedHost = location.hostname === 'localhost' ? '127.0.0.1' : 'localhost';
const expectedOrigin = location.protocol + '//' + expectedHost + ':' + location.port;
const localDescription = description => ({ type: description.type, sdp: description.sdp.split('\\r\\n').map(line => { if (!line.startsWith('a=candidate:')) return line; const fields = line.split(' '); if (fields[7] === 'host') fields[4] = '127.0.0.1'; return fields.join(' '); }).join('\\r\\n') });
const gathered = peer => peer.iceGatheringState === 'complete' ? Promise.resolve() : new Promise(resolve => { const changed = () => { if (peer.iceGatheringState === 'complete') { peer.removeEventListener('icegatheringstatechange', changed); resolve(); } }; peer.addEventListener('icegatheringstatechange', changed); });
window.addEventListener('message', async event => {
  if (event.source !== parent || event.origin !== expectedOrigin || event.data?.fixtureKind !== 'offer') return;
  const receiver = new RTCPeerConnection({ iceServers: [] });
  receiver.ondatachannel = channelEvent => { channelEvent.channel.onmessage = message => { parent.postMessage({ fixtureKind: 'received', value: String(message.data) }, expectedOrigin); receiver.close(); }; };
  try {
    await receiver.setRemoteDescription(event.data.description);
    await receiver.setLocalDescription(await receiver.createAnswer());
    await gathered(receiver);
    parent.postMessage({ fixtureKind: 'answer', description: localDescription(receiver.localDescription) }, expectedOrigin);
  } catch (error) { receiver.close(); parent.postMessage({ fixtureKind: 'error', name: error.name }, expectedOrigin); }
});
parent.postMessage({ fixtureKind: 'ready' }, '*');
`
    for (const variant of ['review', 'fixed']) {
      write(`${entry.directory}/${variant}/receiver.html`, receiverHtml)
      write(`${entry.directory}/${variant}/receiver.js`, receiverJs)
    }
  }
  if (entry.sourcePath.includes('web_messaging_channels') && entry.anchor === 'btn-port') {
    const receiverHtml = '<!doctype html><html lang="en"><meta charset="utf-8"><title>Port receiver</title><script src="./receiver.js"></script></html>\n'
    const receiverJs = "window.addEventListener('message', event => { if (event.data?.fixtureKind !== 'port-setup' || !event.ports[0]) return; const port = event.ports[0]; port.onmessage = message => parent.postMessage({ fixtureKind: 'received', value: String(message.data) }, '*'); parent.postMessage({ fixtureKind: 'port-ready' }, '*'); });\nparent.postMessage({ fixtureKind: 'ready' }, '*');\n"
    for (const variant of ['review', 'fixed']) {
      write(`${entry.directory}/${variant}/receiver.html`, receiverHtml)
      write(`${entry.directory}/${variant}/receiver.js`, receiverJs)
    }
  }
  if (entry.sourcePath.includes('worker_script_loading') && entry.anchor === 'btn-sw') {
    for (const variant of ['review', 'fixed']) {
      write(`${entry.directory}/${variant}/case-sw.js`, "self.addEventListener('install', () => { self.ptkFixtureScript = 'selected'; });\n")
      write(`${entry.directory}/${variant}/fixed-sw.js`, "self.addEventListener('install', () => { self.ptkFixtureScript = 'constant'; });\n")
    }
  }
  if (entry.sourcePath.includes('worker_script_loading') && entry.anchor === 'btn-worker') {
    for (const variant of ['review', 'fixed']) {
      write(`${entry.directory}/${variant}/imported.js`, "postMessage('selected-import');\n")
      write(`${entry.directory}/${variant}/fixed-imported.js`, "postMessage('safe-import');\n")
    }
  }
  if (entry.sourcePath.includes('dom_parser_xss') && ['btn-sethtmlunsafe', 'btn-shadow-sethtmlunsafe'].includes(entry.anchor)) {
    const payload = JSON.stringify({ html: defaultValue(entry) }, null, 2) + '\n'
    for (const variant of ['review', 'fixed']) write(`${entry.directory}/${variant}/payload.json`, payload)
  }
  if (entry.label.toLowerCase().includes('createscripturl')) {
    const body = "document.querySelector('#output').dataset.ptkExecuted = 'true';\n"
    for (const variant of ['review', 'fixed']) write(`${entry.directory}/${variant}/case-script.js`, body)
    if (entry.sourcePath.includes('trusted_types_and_sanitizer_misuse')) write(`${entry.directory}/fixed/fixed-script.js`, "document.querySelector('#output').dataset.ptkSafe = 'true';\n")
  }
  if (entry.sourcePath.includes('response_field_reachability')) {
    const payload = `${JSON.stringify({
      html: '<img data-ptk-evidence="response" src="data:image/png,invalid" onerror="parent.document.querySelector(\'#output\').dataset.ptkExecuted=\'true\'">',
      htmlFragment: '<img data-ptk-evidence="fragment" src="data:image/png,invalid" onerror="parent.document.querySelector(\'#output\').dataset.ptkExecuted=\'true\'">',
      formAction: ['btn-action', 'btn-formaction'].includes(entry.anchor)
        ? 'https://example.invalid/fixture-form-receiver' : './?ptk=response-form',
      formJavascriptAction: ['btn-action-js', 'btn-formaction-js'].includes(entry.anchor)
        ? "javascript:document.querySelector('#output').dataset.ptkExecuted='true'" : 'javascript:void(0)'
    }, null, 2)}\n`
    write(`${entry.directory}/review/payload.json`, payload)
    write(`${entry.directory}/fixed/payload.json`, payload)
  }
}

const document = {
  schema: 'owasp-ptk-playground-atomic-iast/v1',
  version: 1,
  generatedFrom: 'catalog/source-ledger.json',
  summary: { challenges: entries.length, pairedTargets: entries.length * 2 },
  challenges: entries.map((entry) => ({
    id: entry.id,
    title: entry.title,
    sourceId: entry.sourceId,
    sourcePath: entry.sourcePath,
    sourceRoute: entry.sourceRoute,
    sourceScenarioId: entry.sourceScenarioId,
    sourceAnchor: entry.anchor,
    operationKind: entry.operationKind,
    reviewRoute: `./${entry.directory}/review/`,
    repairedRoute: `./${entry.directory}/fixed/`
  }))
}
write('catalog/iast-atomic.json', `${JSON.stringify(document, null, 2)}\n`)
const actualGeneratedFiles = walk('atomic/iast').sort()
const expectedFiles = [...expectedGeneratedFiles].sort()
if (JSON.stringify(actualGeneratedFiles) !== JSON.stringify(expectedFiles)) throw new Error('atomic/iast contains stale or missing generated files')
console.log(JSON.stringify({ mode: checkOnly ? 'check' : 'write', ...document.summary }))
