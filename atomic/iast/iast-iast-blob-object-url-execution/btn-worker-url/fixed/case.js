const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = new URLSearchParams(location.search).get("value") || "postMessage('PTK runtime evidence')"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    const workerUrl = URL.createObjectURL(new Blob(["postMessage('PTK safe worker')"], { type: 'application/javascript' }));
    const worker = new Worker(workerUrl);
    try {
      const message = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Worker response timed out')), 3000);
        worker.onmessage = (event) => { clearTimeout(timer); resolve(event.data); };
        worker.onerror = (event) => { clearTimeout(timer); reject(new Error(event.message)); };
      });
      if (message !== 'PTK safe worker') throw new Error('Unexpected worker control response');
      output.textContent = input.value;
      output.dataset.ptkSafe = 'true';
      evidence.textContent = 'Same Worker constructor received constant Blob code; input remained text';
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
