const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = "ptk-runtime-evidence"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    const params = new URLSearchParams(location.search);
    const selected = false ? (params.get('destination') || input.value) : (new URLSearchParams(location.hash.slice(1)).get('route') || input.value);
    const destination = false ? selected : new URL(location.pathname + '#selected=' + encodeURIComponent(selected), location.href).href;
    history.replaceState({ fixture: true }, '', destination);
    output.textContent = selected;
    evidence.textContent = 'Hash-route source controlled history.replaceState';
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
