const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = "<strong data-ptk-evidence=\"runtime\">PTK runtime evidence</strong>"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    const sender = new BroadcastChannel('ptk-atomic');
    const receiver = new BroadcastChannel('ptk-atomic');
    try {
      const received = new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Broadcast response timed out')), 2000);
        receiver.onmessage = (event) => { clearTimeout(timer); output.innerHTML = String(event.data); resolve(); };
      });
      sender.postMessage(input.value);
      await received;
      evidence.textContent = 'Broadcast value received and rendered';
    } finally {
      sender.close();
      receiver.close();
    }
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
