const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = "ptk-runtime-evidence"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    const selected = new URLSearchParams(location.search).get('destination') || input.value;
    const target = new URLSearchParams(location.search).get('mode') === 'external' || selected.startsWith('javascript:') || selected.startsWith('data:') ? selected : new URL(location.pathname + location.search + '#selected=' + encodeURIComponent(selected), location.href).href;
    const opened = window.open(target, selected.startsWith('data:') ? 'preview' : '_blank');
    if (!opened) throw new Error('Popup blocked');
    output.textContent = selected;
    evidence.textContent = 'Query-selected destination reached window.open';
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
