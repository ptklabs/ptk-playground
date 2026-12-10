const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = "postMessage('PTK runtime evidence')"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    const workerUrl = URL.createObjectURL(new Blob([input.value], { type: 'application/javascript' }));
    const worker = new Worker(workerUrl);
    try {
      const message = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Worker response timed out')), 3000);
        worker.onmessage = (event) => { clearTimeout(timer); resolve(event.data); };
        worker.onerror = (event) => { clearTimeout(timer); reject(new Error(event.message)); };
      });
      output.textContent = String(message);
      evidence.textContent = 'Worker executed the prepared script and returned its message';
    } finally {
      worker.terminate();
      URL.revokeObjectURL(workerUrl);
    }
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
