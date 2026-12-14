const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = "ptk-runtime-evidence"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    const selected = new URLSearchParams(location.search).get('destination') || input.value;
    if (selected.startsWith('data:')) { const frameLocation = document.querySelector('#preview').contentWindow.location; const constant = new URL('./?fixture=safe-frame', location.href).href; frameLocation.replace(constant); } else { location.replace(new URL(location.pathname + location.search + '#safe-route', location.href).href); }
    output.textContent = selected;
    evidence.textContent = 'Same Location setter received a constant client route';
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
