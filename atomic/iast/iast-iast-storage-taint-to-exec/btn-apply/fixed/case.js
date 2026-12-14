const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = "document.querySelector('#output').textContent='PTK runtime evidence'"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    localStorage.setItem('ptkAtomicExecution', input.value);
    const stored = localStorage.getItem('ptkAtomicExecution');
    output.textContent = stored;
    Function.apply(null, ["document.querySelector('#output').dataset.ptkSafe = 'true'"])();
    evidence.textContent = 'Same storage read; Function.apply received constant code';
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
