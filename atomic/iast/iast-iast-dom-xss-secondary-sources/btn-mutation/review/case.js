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
    const fragment = document.createRange().createContextualFragment(stored);
    output.appendChild(fragment);
    evidence.textContent = 'Fragment appended';
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
