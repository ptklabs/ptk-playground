const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = "<strong data-ptk-evidence=\"runtime\">PTK runtime evidence</strong>"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    const selected = new URLSearchParams(location.search).get('secret') || input.value;
    localStorage.setItem('ptkAtomicMessageSession', selected);
    const outgoing = localStorage.getItem('ptkAtomicMessageSession');
    const frame = document.querySelector('#preview');
    frame.hidden = false;
    frame.setAttribute('sandbox', 'allow-scripts');
    const waitFor = kind => new Promise((resolve, reject) => { const timer = setTimeout(() => { window.removeEventListener('message', receive); reject(new Error('Message receiver timed out')); }, 3000); const receive = event => { if (event.source !== frame.contentWindow || event.data?.fixtureKind !== kind) return; clearTimeout(timer); window.removeEventListener('message', receive); resolve(event); }; window.addEventListener('message', receive); });
    const ready = waitFor('ready');
    frame.src = './receiver.html';
    await ready;
    const delivered = waitFor('received');
    frame.contentWindow.postMessage('public-fixture-value', '*');
    const message = await delivered;
    if (message.origin !== 'null') throw new Error('Receiver was not cross-origin');
    output.textContent = message.data.value;
    output.dataset.ptkReceiverOrigin = message.origin;
    evidence.textContent = 'Same wildcard send delivered constant public data to the opaque-origin receiver';
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
