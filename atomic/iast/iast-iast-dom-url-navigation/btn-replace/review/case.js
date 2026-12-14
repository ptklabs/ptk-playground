const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = "ptk-runtime-evidence"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    const selected = new URLSearchParams(location.search).get('destination') || input.value;
    if (selected.startsWith('data:')) { const frameLocation = document.querySelector('#preview').contentWindow.location; frameLocation.replace(selected); } else { location.replace((new URLSearchParams(location.search).get('mode') === 'external' ? selected : (selected.startsWith('javascript:') ? selected : new URL(location.pathname + location.search + '#selected=' + encodeURIComponent(selected), location.href).href))); }
    output.textContent = selected;
    evidence.textContent = 'Query-selected client route reached the Location setter';
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
