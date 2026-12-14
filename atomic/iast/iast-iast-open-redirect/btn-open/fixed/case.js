const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = "ptk-runtime-evidence"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    const selected = new URLSearchParams(location.search).get('destination') || input.value;
    const target = new URL(location.pathname + location.search + '#safe-route', location.href).href;
    const opened = window.open(target, selected.startsWith('data:') ? 'preview' : '_blank');
    if (!opened) throw new Error('Popup blocked');
    output.textContent = selected;
    evidence.textContent = 'Same window.open received a constant client route';
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
