const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = "<script>opener.document.querySelector('#output').dataset.ptkExecuted='true'</script>"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    const receiver = new BroadcastChannel('ptk-atomic-window');
    const sender = new BroadcastChannel('ptk-atomic-window');
    const selectedUrl = URL.createObjectURL(new Blob([input.value], { type: 'text/html' }));
    const constantUrl = URL.createObjectURL(new Blob(["<script>opener.document.querySelector('#output').dataset.ptkSafe='true'</script>"], { type: 'text/html' }));
    try {
      const received = new Promise((resolve, reject) => { const timer = setTimeout(() => reject(new Error('Broadcast message timed out')), 3000); receiver.onmessage = event => { clearTimeout(timer); resolve(event.data); }; });
      sender.postMessage(selectedUrl);
      await received;
      const opened = window.open(constantUrl, '_blank');
      if (!opened) throw new Error('Popup blocked');
      output.textContent = input.value;
      evidence.textContent = 'Same broadcast received; window.open used constant Blob HTML';
    } finally { receiver.close(); sender.close(); setTimeout(() => { URL.revokeObjectURL(selectedUrl); URL.revokeObjectURL(constantUrl); }, 3000); }
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
