const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = "ptk-runtime-evidence"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    const selected = new URLSearchParams(location.hash.slice(1)).get('route') || input.value;
    const destination = new URL(location.pathname + '#safe-route', location.href).href;
    history.replaceState({ fixture: true }, '', destination);
    output.textContent = selected;
    evidence.textContent = 'Same history.replaceState received a constant destination';
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
