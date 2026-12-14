const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = "./case-sw.js"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    const selected = new URLSearchParams(location.search).get('script') || input.value;
    if (!('serviceWorker' in navigator)) { evidence.dataset.state = 'unsupported'; evidence.textContent = 'ServiceWorker is unavailable'; return; }
    const registration = await navigator.serviceWorker.register('./fixed-sw.js', { scope: './' });
    try {
      const expected = new URL('./fixed-sw.js', location.href).href;
      const worker = registration.installing || registration.waiting || registration.active;
      if (!worker || worker.scriptURL !== expected) throw new Error('Registered script URL did not match the selected target');
      output.textContent = worker.scriptURL;
      output.dataset.ptkRegisteredScript = worker.scriptURL;
      evidence.textContent = 'Same query value was read; a constant local ServiceWorker script was registered';
    } finally { await registration.unregister(); }
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
