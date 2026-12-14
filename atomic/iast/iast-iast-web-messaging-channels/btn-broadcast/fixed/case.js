const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = "<strong data-ptk-evidence=\"runtime\">PTK runtime evidence</strong>"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    const selected = new URLSearchParams(location.search).get('secret') || input.value;
    const sender = new BroadcastChannel('ptk-atomic-outbound');
    const receiver = new BroadcastChannel('ptk-atomic-outbound');
    try {
      const delivered = new Promise((resolve, reject) => { const timer = setTimeout(() => reject(new Error('Broadcast receiver timed out')), 3000); receiver.onmessage = event => { clearTimeout(timer); resolve(event.data); }; });
      sender.postMessage('public-fixture-value');
      output.textContent = String(await delivered);
      evidence.textContent = 'The selected value remained data while the channel delivered constant public data';
    } finally { sender.close(); receiver.close(); }
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
