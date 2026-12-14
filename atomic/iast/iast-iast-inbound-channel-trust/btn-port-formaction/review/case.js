const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = "https://example.invalid/fixture-button-target"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    const ports = new MessageChannel();
    try {
      const received = new Promise((resolve, reject) => { const timer = setTimeout(() => reject(new Error('Port message timed out')), 3000); ports.port2.onmessage = event => { clearTimeout(timer); resolve(event.data); }; });
      ports.port1.postMessage(input.value);
      const inbound = await received;
      document.querySelector('#case-submit').formAction = inbound;
      evidence.textContent = 'Inbound port message controlled the button form destination';
    } finally { ports.port1.close(); ports.port2.close(); }
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
