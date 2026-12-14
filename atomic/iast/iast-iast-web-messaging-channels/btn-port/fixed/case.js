const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = "document.querySelector('#output').textContent='PTK runtime evidence'"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    const selected = new URLSearchParams(location.search).get('secret') || input.value;
    const frame = document.querySelector('#preview');
    frame.hidden = false;
    frame.setAttribute('sandbox', 'allow-scripts');
    const waitFor = kind => new Promise((resolve, reject) => { const timer = setTimeout(() => { window.removeEventListener('message', receive); reject(new Error('Port receiver timed out')); }, 3000); const receive = event => { if (event.source !== frame.contentWindow || event.data?.fixtureKind !== kind) return; clearTimeout(timer); window.removeEventListener('message', receive); resolve(event); }; window.addEventListener('message', receive); });
    const ready = waitFor('ready');
    frame.src = './receiver.html';
    await ready;
    const channel = new MessageChannel();
    try {
      const portReady = waitFor('port-ready');
      frame.contentWindow.postMessage({ fixtureKind: 'port-setup' }, '*', [channel.port2]);
      await portReady;
      const delivered = waitFor('received');
      channel.port1.postMessage('public-fixture-value');
      const message = await delivered;
      if (message.origin !== 'null') throw new Error('Port receiver was not cross-origin');
      output.textContent = message.data.value;
      output.dataset.ptkReceiverOrigin = message.origin;
      evidence.textContent = 'The selected value remained data while MessagePort delivered constant public data';
    } finally { channel.port1.close(); }
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
