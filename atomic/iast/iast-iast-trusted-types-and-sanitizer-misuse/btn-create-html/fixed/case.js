const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = new URLSearchParams(location.search).get("value") || "<img data-ptk-evidence=\"policy\" src=\"data:image/png,invalid\" onerror=\"document.querySelector('#output').dataset.ptkExecuted='true'\">"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    const selected = new URLSearchParams(location.search).get('value') ?? input.value;
    const policy = trustedTypes.createPolicy('ptk-html-' + Date.now(), { createHTML: (candidate) => { const node = document.createElement('div'); node.textContent = candidate; return node.innerHTML; } });
    output.innerHTML = policy.createHTML(selected);
    evidence.textContent = 'Same HTML policy escaped the selected input before interpretation';
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
