const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = "<img data-ptk-evidence=\"runtime\" src=\"data:image/png,invalid\" onerror=\"parent.document.querySelector('#output').dataset.ptkExecuted='true'\">"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    localStorage.setItem('ptkAtomicSecondaryHtml', input.value);
    const stored = localStorage.getItem('ptkAtomicSecondaryHtml');
    const fragment = document.createRange().createContextualFragment('<p data-ptk-control="constant">Known safe markup</p>');
    output.appendChild(fragment);
    output.appendChild(document.createTextNode(stored));
    evidence.textContent = 'Same appendChild sink received constant fragment; input remained text';
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
