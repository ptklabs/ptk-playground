const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = "<img data-ptk-evidence=\"inbound\" src=\"data:image/png,invalid\" onerror=\"document.querySelector('#output').dataset.ptkExecuted='true'\">"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    const receiver = new BroadcastChannel('ptk-atomic-inbound');
    const sender = new BroadcastChannel('ptk-atomic-inbound');
    try {
      const received = new Promise((resolve, reject) => { const timer = setTimeout(() => reject(new Error('Broadcast message timed out')), 3000); receiver.onmessage = event => { clearTimeout(timer); resolve(event.data); }; });
      sender.postMessage(input.value);
      const inbound = await received;
      output.innerHTML = '<p data-ptk-control="constant">Known safe markup</p>';
      output.appendChild(document.createTextNode(inbound));
      evidence.textContent = 'Same broadcast received; HTML sink used constant markup';
    } finally { receiver.close(); sender.close(); }
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
