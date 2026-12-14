const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = "https://example.invalid/fixture-form-target"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    const workerUrl = URL.createObjectURL(new Blob(['self.onmessage = event => postMessage(event.data)'], { type: 'application/javascript' }));
    const worker = new Worker(workerUrl);
    try {
      const received = new Promise((resolve, reject) => { const timer = setTimeout(() => reject(new Error('Worker message timed out')), 3000); worker.onmessage = event => { clearTimeout(timer); resolve(event.data); }; worker.onerror = event => { clearTimeout(timer); reject(new Error(event.message)); }; });
      worker.postMessage(input.value);
      const inbound = await received;
      document.querySelector('#case-form').action = inbound;
      evidence.textContent = 'Inbound worker message controlled the form destination';
    } finally { worker.terminate(); URL.revokeObjectURL(workerUrl); }
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
