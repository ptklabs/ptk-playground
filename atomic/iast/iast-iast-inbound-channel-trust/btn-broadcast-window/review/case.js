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
    try {
      const received = new Promise((resolve, reject) => { const timer = setTimeout(() => reject(new Error('Broadcast message timed out')), 3000); receiver.onmessage = event => { clearTimeout(timer); resolve(event.data); }; });
      sender.postMessage(selectedUrl);
      const inbound = await received;
      const opened = window.open(inbound, '_blank');
      if (!opened) throw new Error('Popup blocked');
      evidence.textContent = 'Inbound broadcast object URL reached window.open';
    } finally { receiver.close(); sender.close(); setTimeout(() => URL.revokeObjectURL(selectedUrl), 3000); }
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
