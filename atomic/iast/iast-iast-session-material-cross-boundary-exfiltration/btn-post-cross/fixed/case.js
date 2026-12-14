const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = "<strong data-ptk-evidence=\"runtime\">PTK runtime evidence</strong>"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    if (new URLSearchParams(location.search).get('mode') === 'cross-origin') { const selected = new URLSearchParams(location.search).get('secret') || input.value;
    localStorage.setItem('ptkAtomicExactMessageSession', selected);
    const outgoing = localStorage.getItem('ptkAtomicExactMessageSession');
    if (!['localhost', '127.0.0.1'].includes(location.hostname)) { evidence.dataset.state = 'unsupported'; evidence.textContent = 'This local cross-origin pair needs localhost or 127.0.0.1 hosting'; return; }
    const receiverUrl = new URL('./receiver.html', location.href);
    receiverUrl.hostname = location.hostname === 'localhost' ? '127.0.0.1' : 'localhost';
    const frame = document.querySelector('#preview');
    frame.hidden = false;
    const waitFor = kind => new Promise((resolve, reject) => { const timer = setTimeout(() => { window.removeEventListener('message', receive); reject(new Error('Cross-origin receiver timed out')); }, 3000); const receive = event => { if (event.source !== frame.contentWindow || event.origin !== receiverUrl.origin || event.data?.fixtureKind !== kind) return; clearTimeout(timer); window.removeEventListener('message', receive); resolve(event); }; window.addEventListener('message', receive); });
    const ready = waitFor('ready');
    frame.src = receiverUrl.href;
    await ready;
    const delivered = waitFor('received');
    frame.contentWindow.postMessage('public-fixture-value', receiverUrl.origin);
    const message = await delivered;
    output.textContent = message.data.value;
    output.dataset.ptkReceiverOrigin = message.origin;
    output.dataset.ptkTargetOrigin = receiverUrl.origin;
    evidence.textContent = 'Same exact-origin send delivered constant public data to the other origin'; } else { output.textContent = input.value; evidence.textContent = 'Selected message remained text'; }
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
